-- 1) Contract header fields
ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS valor_contratual numeric,
  ADD COLUMN IF NOT EXISTS indice_reajuste text,
  ADD COLUMN IF NOT EXISTS aplicacao_reajuste text,
  ADD COLUMN IF NOT EXISTS termino_aditivo_vigente date,
  ADD COLUMN IF NOT EXISTS repactuacao_combustivel text,
  ADD COLUMN IF NOT EXISTS tipo_locacao text,
  ADD COLUMN IF NOT EXISTS responsavel_faturamento text;

-- 2) Billing fronts
CREATE TABLE public.billing_fronts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  nome text NOT NULL,
  codigo_sistema text,
  numero_contrato_ref text,
  cnpj text,
  empresa_norauto text,
  valor_contratual numeric,
  valor_mensal_medio numeric,
  data_inicio date,
  data_termino date,
  termino_aditivo_vigente date,
  aditivo_vigente text,
  proximo_reajuste date,
  indice_reajuste text,
  aplicacao_reajuste text,
  repactuacao_combustivel text,
  observacoes_reajuste text,
  tipo_locacao text,
  tipo_documento text,
  qtd_notas text,
  periodo_corte text,
  dia_corte integer NOT NULL DEFAULT 0,
  dias_nf_apos_bmm integer NOT NULL DEFAULT 2,
  prazo_vencimento_dias integer NOT NULL DEFAULT 30,
  prazo_vencimento_texto text,
  impostos text,
  forma_pagamento text,
  janela_pagamento text,
  precisa_pedido text,
  responsavel text,
  envio_bmm_responsavel text,
  placa text,
  observacoes text,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN public.billing_fronts.dia_corte IS 'Last day of the measurement period (15, 20...). 0 = end of month.';
CREATE INDEX billing_fronts_contract_idx ON public.billing_fronts(contract_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.billing_fronts TO authenticated;
GRANT ALL ON public.billing_fronts TO service_role;
ALTER TABLE public.billing_fronts ENABLE ROW LEVEL SECURITY;
CREATE POLICY bf_select ON public.billing_fronts FOR SELECT TO authenticated
  USING (public.user_can_access_contract(auth.uid(), contract_id));
CREATE POLICY bf_write ON public.billing_fronts FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor') OR public.has_role(auth.uid(),'analista'))
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor') OR public.has_role(auth.uid(),'analista'));
CREATE TRIGGER bf_touch BEFORE UPDATE ON public.billing_fronts FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- 3) Monthly billing cycles
CREATE TABLE public.billing_cycles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  front_id uuid NOT NULL REFERENCES public.billing_fronts(id) ON DELETE CASCADE,
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  competencia date NOT NULL,
  periodo_inicio date,
  periodo_fim date,
  bmm_previsto date,
  bmm_enviado_em date,
  nf_prevista date,
  nf_emitida_em date,
  documento_tipo text,
  documento_numero text,
  valor_faturado numeric,
  enviado_cliente_em date,
  vencimento date,
  pago_em date,
  valor_pago numeric,
  atraso_cliente boolean NOT NULL DEFAULT false,
  measurement_id uuid REFERENCES public.measurements(id) ON DELETE SET NULL,
  observacoes text,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (front_id, competencia)
);
COMMENT ON COLUMN public.billing_cycles.competencia IS 'First day of the billing month (month the BMM is sent / NF is issued).';
CREATE INDEX billing_cycles_comp_idx ON public.billing_cycles(competencia);
CREATE INDEX billing_cycles_contract_idx ON public.billing_cycles(contract_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.billing_cycles TO authenticated;
GRANT ALL ON public.billing_cycles TO service_role;
ALTER TABLE public.billing_cycles ENABLE ROW LEVEL SECURITY;
CREATE POLICY bc_select ON public.billing_cycles FOR SELECT TO authenticated
  USING (public.user_can_access_contract(auth.uid(), contract_id));
CREATE POLICY bc_write ON public.billing_cycles FOR ALL TO authenticated
  USING (public.user_can_access_contract(auth.uid(), contract_id) AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor') OR public.has_role(auth.uid(),'analista') OR public.has_role(auth.uid(),'fiscal')))
  WITH CHECK (public.user_can_access_contract(auth.uid(), contract_id) AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor') OR public.has_role(auth.uid(),'analista') OR public.has_role(auth.uid(),'fiscal')));
CREATE TRIGGER bc_touch BEFORE UPDATE ON public.billing_cycles FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Planned dates for a front in a billing month
CREATE OR REPLACE FUNCTION public.billing_planned_dates(_dia_corte int, _dias_nf int, _prazo int, _comp date)
RETURNS TABLE(periodo_inicio date, periodo_fim date, bmm_previsto date, nf_prevista date, vencimento date)
LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE m date := date_trunc('month', _comp)::date; pf date;
BEGIN
  IF coalesce(_dia_corte,0) <= 0 OR _dia_corte >= 28 THEN
    pf := m - 1;                                   -- previous month end
    periodo_inicio := date_trunc('month', pf)::date;
  ELSE
    pf := m + (_dia_corte - 1);
    periodo_inicio := (pf - interval '1 month')::date + 1;
  END IF;
  periodo_fim := pf;
  bmm_previsto := pf + 1;
  nf_prevista := bmm_previsto + greatest(coalesce(_dias_nf,0),0);
  vencimento := nf_prevista + greatest(coalesce(_prazo,0),0);
  RETURN NEXT;
END $$;

CREATE OR REPLACE FUNCTION public.generate_billing_cycles(_competencia date)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int; comp date := date_trunc('month', _competencia)::date;
BEGIN
  IF NOT (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'gestor') OR has_role(auth.uid(),'analista')) THEN
    RAISE EXCEPTION 'Sem permissão para gerar o faturamento do mês';
  END IF;
  INSERT INTO billing_cycles (front_id, contract_id, competencia, periodo_inicio, periodo_fim, bmm_previsto, nf_prevista, vencimento, documento_tipo, updated_by)
  SELECT f.id, f.contract_id, comp, d.periodo_inicio, d.periodo_fim, d.bmm_previsto, d.nf_prevista, d.vencimento, f.tipo_documento, auth.uid()
  FROM billing_fronts f
  CROSS JOIN LATERAL billing_planned_dates(f.dia_corte, f.dias_nf_apos_bmm, f.prazo_vencimento_dias, comp) d
  WHERE f.ativo AND (f.data_termino IS NULL OR f.data_termino >= d.periodo_inicio OR f.termino_aditivo_vigente >= d.periodo_inicio)
    AND (f.data_inicio IS NULL OR f.data_inicio <= d.periodo_fim)
  ON CONFLICT (front_id, competencia) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.generate_billing_cycles(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_billing_cycles(date) TO authenticated;

-- 4) Measurement status history + locked transitions
CREATE TABLE public.measurement_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  measurement_id uuid NOT NULL REFERENCES public.measurements(id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  motivo text,
  changed_by uuid,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX msh_measurement_idx ON public.measurement_status_history(measurement_id, changed_at DESC);
GRANT SELECT ON public.measurement_status_history TO authenticated;
GRANT ALL ON public.measurement_status_history TO service_role;
ALTER TABLE public.measurement_status_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY msh_select ON public.measurement_status_history FOR SELECT TO authenticated
  USING (public.user_can_access_measurement(auth.uid(), measurement_id));

CREATE OR REPLACE FUNCTION public.tg_measurement_status_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND current_user IN ('authenticated','anon') THEN
    RAISE EXCEPTION 'Use o fluxo de aprovação para mudar o status da medição';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_measurement_status_guard BEFORE UPDATE OF status ON public.measurements
  FOR EACH ROW EXECUTE FUNCTION public.tg_measurement_status_guard();

CREATE OR REPLACE FUNCTION public.tg_measurement_status_log()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO measurement_status_history(measurement_id, from_status, to_status, motivo, changed_by)
    VALUES (NEW.id, NULL, NEW.status::text, 'Medição criada', auth.uid());
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO measurement_status_history(measurement_id, from_status, to_status, motivo, changed_by)
    VALUES (NEW.id, OLD.status::text, NEW.status::text, nullif(current_setting('app.status_motivo', true), ''), auth.uid());
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_measurement_status_log AFTER INSERT OR UPDATE OF status ON public.measurements
  FOR EACH ROW EXECUTE FUNCTION public.tg_measurement_status_log();

CREATE OR REPLACE FUNCTION public.advance_measurement_status(_measurement_id uuid, _to measurement_status, _motivo text DEFAULT NULL)
RETURNS measurement_status LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  m record; uid uuid := auth.uid();
  ord text[] := ARRAY['rascunho','enviado_fornecedor','em_validacao_fiscal','em_rateio_analista','aprovacao_gestor','aprovado'];
  i_from int; i_to int; is_admin bool; ok bool := false;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Faça login para continuar'; END IF;
  SELECT * INTO m FROM measurements WHERE id = _measurement_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Medição não encontrada'; END IF;
  IF NOT user_can_access_contract(uid, m.contract_id) THEN RAISE EXCEPTION 'Sem acesso a este contrato'; END IF;
  IF m.status = _to THEN RETURN _to; END IF;
  is_admin := has_role(uid,'admin');
  i_from := array_position(ord, m.status::text);
  i_to := array_position(ord, _to::text);

  IF _to = 'rejeitado' THEN
    IF coalesce(btrim(_motivo),'') = '' THEN RAISE EXCEPTION 'Informe o motivo da rejeição'; END IF;
    ok := is_admin OR has_role(uid,'gestor') OR has_role(uid,'fiscal') OR has_role(uid,'analista');
  ELSIF m.status = 'rejeitado' OR (i_from IS NOT NULL AND i_to IS NOT NULL AND i_to < i_from) THEN
    IF coalesce(btrim(_motivo),'') = '' THEN RAISE EXCEPTION 'Informe o motivo para reabrir a medição'; END IF;
    ok := is_admin OR has_role(uid,'gestor');
  ELSIF i_from IS NOT NULL AND i_to = i_from + 1 THEN
    ok := is_admin OR CASE m.status::text
      WHEN 'rascunho' THEN has_role(uid,'fornecedor') OR has_role(uid,'gestor')
      WHEN 'enviado_fornecedor' THEN has_role(uid,'fiscal')
      WHEN 'em_validacao_fiscal' THEN has_role(uid,'fiscal')
      WHEN 'em_rateio_analista' THEN has_role(uid,'analista')
      WHEN 'aprovacao_gestor' THEN has_role(uid,'gestor')
      ELSE false END;
    IF NOT ok THEN RAISE EXCEPTION 'Seu perfil não pode executar esta etapa'; END IF;
  ELSE
    RAISE EXCEPTION 'Não é possível pular etapas: a medição está em "%" e só pode avançar para a próxima etapa', m.status;
  END IF;
  IF NOT ok THEN RAISE EXCEPTION 'Seu perfil não pode executar esta mudança'; END IF;

  PERFORM set_config('app.status_motivo', coalesce(_motivo,''), true);
  UPDATE measurements SET status = _to,
    enviado_em = CASE WHEN _to = 'enviado_fornecedor' THEN now() ELSE enviado_em END,
    validado_fiscal_em = CASE WHEN _to = 'em_rateio_analista' THEN now() WHEN i_to IS NOT NULL AND i_to < 3 THEN NULL ELSE validado_fiscal_em END,
    ratificado_analista_em = CASE WHEN _to = 'aprovacao_gestor' THEN now() WHEN i_to IS NOT NULL AND i_to < 4 THEN NULL ELSE ratificado_analista_em END,
    aprovado_gestor_em = CASE WHEN _to = 'aprovado' THEN now() WHEN _to <> 'aprovado' THEN NULL ELSE aprovado_gestor_em END
  WHERE id = _measurement_id;
  PERFORM set_config('app.status_motivo', '', true);

  -- link approved value to the month's billing cycle of the contract (single active front only)
  IF _to = 'aprovado' THEN
    UPDATE billing_cycles bc SET measurement_id = m.id,
      valor_faturado = coalesce(bc.valor_faturado, (SELECT valor_liquido FROM measurements WHERE id = m.id))
    WHERE bc.contract_id = m.contract_id
      AND bc.measurement_id IS NULL
      AND bc.periodo_fim BETWEEN m.periodo_inicio AND m.periodo_fim + 31
      AND (SELECT count(*) FROM billing_fronts f WHERE f.contract_id = m.contract_id AND f.ativo) = 1;
  END IF;
  RETURN _to;
END $$;
REVOKE ALL ON FUNCTION public.advance_measurement_status(uuid, measurement_status, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.advance_measurement_status(uuid, measurement_status, text) TO authenticated;

-- 5) Atomic role change
CREATE OR REPLACE FUNCTION public.set_user_role(_user_id uuid, _role app_role)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Apenas administradores podem alterar perfis'; END IF;
  IF _user_id = auth.uid() AND _role <> 'admin' AND (SELECT count(*) FROM user_roles WHERE role = 'admin') <= 1 THEN
    RAISE EXCEPTION 'Você é o único administrador; defina outro administrador antes de trocar o seu perfil';
  END IF;
  DELETE FROM user_roles WHERE user_id = _user_id;
  INSERT INTO user_roles(user_id, role) VALUES (_user_id, _role);
END $$;
REVOKE ALL ON FUNCTION public.set_user_role(uuid, app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_user_role(uuid, app_role) TO authenticated;

-- 6) Monthly finance aggregation (respects RLS of the caller)
CREATE OR REPLACE FUNCTION public.finance_monthly()
RETURNS TABLE(contract_id uuid, mes date, status measurement_status, qtd bigint, bruto numeric, glosa numeric, glosa_sla numeric, liquido numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT m.contract_id, date_trunc('month', m.periodo_inicio)::date, m.status, count(*),
         sum(m.valor_bruto), sum(m.valor_glosa), sum(m.valor_glosa_sla), sum(m.valor_liquido)
  FROM measurements m
  GROUP BY 1,2,3
$$;
GRANT EXECUTE ON FUNCTION public.finance_monthly() TO authenticated;