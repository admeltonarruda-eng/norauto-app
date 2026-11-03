-- ===== Filiais (cada CNPJ Norauto) e acessos =====
CREATE TABLE public.filiais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  razao_social text,
  cnpj text UNIQUE,
  uf text,
  cidade text,
  codigo text,
  is_matriz boolean NOT NULL DEFAULT false,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX filiais_uma_matriz ON public.filiais (is_matriz) WHERE is_matriz;

CREATE TABLE public.filial_acessos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  filial_id uuid NOT NULL REFERENCES public.filiais(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, filial_id)
);

CREATE TABLE public.contract_filiais (
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  filial_id uuid NOT NULL REFERENCES public.filiais(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (contract_id, filial_id)
);

ALTER TABLE public.contracts ADD COLUMN IF NOT EXISTS filial_id uuid REFERENCES public.filiais(id) ON DELETE SET NULL;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS filial_ativa uuid REFERENCES public.filiais(id) ON DELETE SET NULL;
ALTER TABLE public.sgg_colaboradores ADD COLUMN IF NOT EXISTS filial_id uuid REFERENCES public.filiais(id) ON DELETE SET NULL;
ALTER TABLE public.sgg_veiculos ADD COLUMN IF NOT EXISTS filial_id uuid REFERENCES public.filiais(id) ON DELETE SET NULL;
ALTER TABLE public.sgg_documentos ADD COLUMN IF NOT EXISTS filial_id uuid REFERENCES public.filiais(id) ON DELETE SET NULL;
ALTER TABLE public.sgg_acoes ADD COLUMN IF NOT EXISTS filial_id uuid REFERENCES public.filiais(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS contracts_filial_idx ON public.contracts(filial_id);

COMMENT ON TABLE public.branches IS 'DEPRECATED: replaced by public.filiais';
COMMENT ON TABLE public.branch_access IS 'DEPRECATED: replaced by public.filial_acessos';
COMMENT ON COLUMN public.contracts.branch_id IS 'DEPRECATED: replaced by contracts.filial_id';

-- ===== Funções de visão por filial =====
CREATE OR REPLACE FUNCTION public.is_master(_u uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(_u, 'admin') OR EXISTS (
    SELECT 1 FROM public.filial_acessos fa JOIN public.filiais f ON f.id = fa.filial_id
     WHERE fa.user_id = _u AND f.is_matriz AND f.ativo)
$$;

CREATE OR REPLACE FUNCTION public.filiais_permitidas(_u uuid) RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT f.id FROM public.filiais f
   WHERE f.ativo AND (public.is_master(_u)
     OR f.id IN (SELECT filial_id FROM public.filial_acessos WHERE user_id = _u))
$$;

CREATE OR REPLACE FUNCTION public.filial_filtro(_u uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.filial_ativa FROM public.profiles p
   WHERE p.id = _u AND p.filial_ativa IN (SELECT public.filiais_permitidas(_u))
$$;

CREATE OR REPLACE FUNCTION public.filiais_efetivas(_u uuid) RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT x FROM (SELECT public.filial_filtro(_u) AS x) t WHERE x IS NOT NULL
  UNION ALL
  SELECT id FROM public.filiais_permitidas(_u) AS id WHERE public.filial_filtro(_u) IS NULL
$$;

-- Matriz sem filtro de filial enxerga tudo (inclusive registros ainda sem filial).
CREATE OR REPLACE FUNCTION public.ve_tudo(_u uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_master(_u) AND public.filial_filtro(_u) IS NULL
$$;

CREATE OR REPLACE FUNCTION public.filial_visivel(_u uuid, _filial uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.ve_tudo(_u) OR (_filial IS NOT NULL AND _filial IN (SELECT public.filiais_efetivas(_u)))
$$;

CREATE OR REPLACE FUNCTION public.contrato_filial_ok(_u uuid, _filial uuid, _contract uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.ve_tudo(_u)
      OR (_filial IS NOT NULL AND _filial IN (SELECT public.filiais_efetivas(_u)))
      OR EXISTS (SELECT 1 FROM public.contract_filiais cf
                  WHERE cf.contract_id = _contract AND cf.filial_id IN (SELECT public.filiais_efetivas(_u)))
$$;

CREATE OR REPLACE FUNCTION public.contrato_na_filial(_u uuid, _contract uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.contracts c WHERE c.id = _contract
                   AND public.contrato_filial_ok(_u, c.filial_id, c.id))
$$;

CREATE OR REPLACE FUNCTION public.filial_padrao(_u uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(
    public.filial_filtro(_u),
    (SELECT fa.filial_id FROM public.filial_acessos fa JOIN public.filiais f ON f.id = fa.filial_id
      WHERE fa.user_id = _u AND f.ativo ORDER BY f.is_matriz DESC, f.nome LIMIT 1),
    (SELECT id FROM public.filiais WHERE is_matriz AND ativo LIMIT 1))
$$;

CREATE OR REPLACE FUNCTION public.minha_visao_filial() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'master', public.is_master(auth.uid()),
    'filial_ativa', public.filial_filtro(auth.uid()),
    'permitidas', coalesce((SELECT jsonb_agg(x) FROM public.filiais_permitidas(auth.uid()) x), '[]'::jsonb))
$$;

CREATE OR REPLACE FUNCTION public.definir_filial_ativa(_filial uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Faça login para continuar'; END IF;
  IF _filial IS NOT NULL AND _filial NOT IN (SELECT public.filiais_permitidas(auth.uid())) THEN
    RAISE EXCEPTION 'Você não tem acesso a esta filial';
  END IF;
  IF _filial IS NULL AND NOT public.is_master(auth.uid())
     AND (SELECT count(*) FROM public.filiais_permitidas(auth.uid())) = 0 THEN
    RAISE EXCEPTION 'Você não tem filial liberada';
  END IF;
  UPDATE public.profiles SET filial_ativa = _filial WHERE id = auth.uid();
  RETURN _filial;
END $$;

GRANT EXECUTE ON FUNCTION public.is_master(uuid), public.filiais_permitidas(uuid), public.filial_filtro(uuid),
  public.filiais_efetivas(uuid), public.ve_tudo(uuid), public.filial_visivel(uuid, uuid),
  public.contrato_filial_ok(uuid, uuid, uuid), public.contrato_na_filial(uuid, uuid), public.filial_padrao(uuid),
  public.minha_visao_filial(), public.definir_filial_ativa(uuid) TO authenticated;

-- ===== Acesso a contratos passa a respeitar a filial =====
CREATE OR REPLACE FUNCTION public.user_can_access_contract(_user_id uuid, _contract_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.contracts c
     WHERE c.id = _contract_id
       AND (c.gestor_id = _user_id OR c.fiscal_id = _user_id OR c.analista_id = _user_id OR c.fornecedor_id = _user_id
            OR ((public.has_role(_user_id,'admin') OR public.has_role(_user_id,'gestor') OR public.has_role(_user_id,'gerente_geral'))
                AND public.contrato_filial_ok(_user_id, c.filial_id, c.id))))
$$;

CREATE OR REPLACE FUNCTION public.my_contract_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.id FROM public.contracts c WHERE public.user_can_access_contract(auth.uid(), c.id)
$$;

DROP POLICY IF EXISTS view_contracts_by_role ON public.contracts;
DROP POLICY IF EXISTS manage_contracts_admin ON public.contracts;
CREATE POLICY contracts_select ON public.contracts FOR SELECT TO authenticated USING (
  gestor_id = auth.uid() OR fiscal_id = auth.uid() OR analista_id = auth.uid() OR fornecedor_id = auth.uid()
  OR ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor') OR public.has_role(auth.uid(),'gerente_geral'))
      AND public.contrato_filial_ok(auth.uid(), filial_id, id)));
CREATE POLICY contracts_insert ON public.contracts FOR INSERT TO authenticated WITH CHECK (
  (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor')) AND public.filial_visivel(auth.uid(), filial_id));
CREATE POLICY contracts_update ON public.contracts FOR UPDATE TO authenticated
  USING ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor')) AND public.contrato_filial_ok(auth.uid(), filial_id, id))
  WITH CHECK ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor')) AND public.contrato_filial_ok(auth.uid(), filial_id, id));
CREATE POLICY contracts_delete ON public.contracts FOR DELETE TO authenticated
  USING ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor')) AND public.contrato_filial_ok(auth.uid(), filial_id, id));

-- Contrato novo nasce na filial de quem cadastra.
CREATE OR REPLACE FUNCTION public.tg_set_filial_padrao() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.filial_id IS NULL THEN
    IF TG_TABLE_NAME = 'sgg_documentos' THEN
      NEW.filial_id := coalesce(
        (SELECT filial_id FROM public.sgg_colaboradores WHERE id = NEW.colaborador_id),
        (SELECT filial_id FROM public.sgg_veiculos WHERE id = NEW.veiculo_id));
    ELSIF TG_TABLE_NAME = 'sgg_acoes' THEN
      NEW.filial_id := (SELECT filial_id FROM public.contracts WHERE id = NEW.contract_id);
    END IF;
  END IF;
  IF NEW.filial_id IS NULL THEN NEW.filial_id := public.filial_padrao(auth.uid()); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER set_filial_padrao BEFORE INSERT ON public.contracts FOR EACH ROW EXECUTE FUNCTION public.tg_set_filial_padrao();
CREATE TRIGGER set_filial_padrao BEFORE INSERT ON public.sgg_colaboradores FOR EACH ROW EXECUTE FUNCTION public.tg_set_filial_padrao();
CREATE TRIGGER set_filial_padrao BEFORE INSERT ON public.sgg_veiculos FOR EACH ROW EXECUTE FUNCTION public.tg_set_filial_padrao();
CREATE TRIGGER set_filial_padrao BEFORE INSERT ON public.sgg_documentos FOR EACH ROW EXECUTE FUNCTION public.tg_set_filial_padrao();
CREATE TRIGGER set_filial_padrao BEFORE INSERT ON public.sgg_acoes FOR EACH ROW EXECUTE FUNCTION public.tg_set_filial_padrao();

-- Políticas antes só por papel passam a exigir acesso ao contrato.
DROP POLICY IF EXISTS bf_write ON public.billing_fronts;
CREATE POLICY bf_write ON public.billing_fronts FOR ALL TO authenticated
  USING ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor') OR public.has_role(auth.uid(),'analista')) AND public.user_can_access_contract(auth.uid(), contract_id))
  WITH CHECK ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor') OR public.has_role(auth.uid(),'analista')) AND public.user_can_access_contract(auth.uid(), contract_id));
DROP POLICY IF EXISTS manage_qqp ON public.qqp_items;
CREATE POLICY manage_qqp ON public.qqp_items FOR ALL TO authenticated
  USING ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor')) AND public.user_can_access_contract(auth.uid(), contract_id))
  WITH CHECK ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor')) AND public.user_can_access_contract(auth.uid(), contract_id));
DROP POLICY IF EXISTS delete_measurements ON public.measurements;
CREATE POLICY delete_measurements ON public.measurements FOR DELETE TO authenticated
  USING ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor')) AND public.user_can_access_contract(auth.uid(), contract_id));
DROP POLICY IF EXISTS amend_insert ON public.contract_amendments;
CREATE POLICY amend_insert ON public.contract_amendments FOR INSERT TO authenticated
  WITH CHECK ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor')) AND public.user_can_access_contract(auth.uid(), contract_id));
DROP POLICY IF EXISTS amend_delete ON public.contract_amendments;
CREATE POLICY amend_delete ON public.contract_amendments FOR DELETE TO authenticated
  USING ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor')) AND public.user_can_access_contract(auth.uid(), contract_id));
DROP POLICY IF EXISTS delete_expense_records ON public.expense_records;
CREATE POLICY delete_expense_records ON public.expense_records FOR DELETE TO authenticated
  USING ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor')) AND public.user_can_access_measurement(auth.uid(), measurement_id));
DROP POLICY IF EXISTS manage_sla ON public.sla_evaluations;
CREATE POLICY manage_sla ON public.sla_evaluations FOR ALL TO authenticated
  USING ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor') OR public.has_role(auth.uid(),'fiscal')) AND public.user_can_access_contract(auth.uid(), contract_id))
  WITH CHECK ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor') OR public.has_role(auth.uid(),'fiscal')) AND public.user_can_access_contract(auth.uid(), contract_id));

-- ===== SGG por filial =====
DROP POLICY IF EXISTS "SGG equipe interna" ON public.sgg_colaboradores;
DROP POLICY IF EXISTS "SGG equipe interna" ON public.sgg_veiculos;
DROP POLICY IF EXISTS "SGG equipe interna" ON public.sgg_documentos;
DROP POLICY IF EXISTS "SGG equipe interna" ON public.sgg_auditorias;
DROP POLICY IF EXISTS "SGG equipe interna" ON public.sgg_auditoria_respostas;
DROP POLICY IF EXISTS "SGG equipe interna" ON public.sgg_acoes;
CREATE POLICY sgg_filial ON public.sgg_colaboradores FOR ALL TO authenticated
  USING (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id))
  WITH CHECK (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id));
CREATE POLICY sgg_filial ON public.sgg_veiculos FOR ALL TO authenticated
  USING (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id))
  WITH CHECK (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id));
CREATE POLICY sgg_filial ON public.sgg_documentos FOR ALL TO authenticated
  USING (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id))
  WITH CHECK (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id));
CREATE POLICY sgg_filial ON public.sgg_auditorias FOR ALL TO authenticated
  USING (public.sgg_pode(auth.uid()) AND public.contrato_na_filial(auth.uid(), contract_id))
  WITH CHECK (public.sgg_pode(auth.uid()) AND public.contrato_na_filial(auth.uid(), contract_id));
CREATE POLICY sgg_filial ON public.sgg_auditoria_respostas FOR ALL TO authenticated
  USING (public.sgg_pode(auth.uid()) AND EXISTS (SELECT 1 FROM public.sgg_auditorias a WHERE a.id = auditoria_id))
  WITH CHECK (public.sgg_pode(auth.uid()) AND EXISTS (SELECT 1 FROM public.sgg_auditorias a WHERE a.id = auditoria_id));
CREATE POLICY sgg_filial ON public.sgg_acoes FOR ALL TO authenticated
  USING (public.sgg_pode(auth.uid()) AND CASE WHEN contract_id IS NOT NULL THEN public.contrato_na_filial(auth.uid(), contract_id) ELSE public.filial_visivel(auth.uid(), filial_id) END)
  WITH CHECK (public.sgg_pode(auth.uid()) AND CASE WHEN contract_id IS NOT NULL THEN public.contrato_na_filial(auth.uid(), contract_id) ELSE public.filial_visivel(auth.uid(), filial_id) END);

-- ===== Grants e políticas das novas tabelas =====
GRANT SELECT ON public.filiais, public.filial_acessos, public.contract_filiais TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.filiais, public.filial_acessos, public.contract_filiais TO authenticated;
GRANT ALL ON public.filiais, public.filial_acessos, public.contract_filiais TO service_role;
ALTER TABLE public.filiais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.filial_acessos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contract_filiais ENABLE ROW LEVEL SECURITY;
CREATE POLICY filiais_select ON public.filiais FOR SELECT TO authenticated USING (true);
CREATE POLICY filiais_admin ON public.filiais FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY filial_acessos_select ON public.filial_acessos FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE POLICY filial_acessos_admin ON public.filial_acessos FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY contract_filiais_select ON public.contract_filiais FOR SELECT TO authenticated
  USING (public.user_can_access_contract(auth.uid(), contract_id));
CREATE POLICY contract_filiais_admin ON public.contract_filiais FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER touch_filiais BEFORE UPDATE ON public.filiais FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ===== RPCs privilegiadas passam a checar o contrato =====
CREATE OR REPLACE FUNCTION public.apply_contract_readjustment(_contract_id uuid, _percentual numeric, _indice text, _data_aplicacao date, _observacoes text DEFAULT NULL::text)
 RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid(); antes numeric; depois numeric; fator numeric;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Faça login para continuar'; END IF;
  IF NOT (has_role(uid,'admin') OR has_role(uid,'gestor')) THEN
    RAISE EXCEPTION 'Somente administradores e gestores podem aplicar reajustes';
  END IF;
  IF NOT public.user_can_access_contract(uid, _contract_id) THEN RAISE EXCEPTION 'Contrato de outra filial'; END IF;
  IF _percentual IS NULL OR _percentual <= -50 OR _percentual > 100 THEN
    RAISE EXCEPTION 'Percentual de reajuste inválido';
  END IF;
  IF coalesce(btrim(_indice),'') = '' THEN RAISE EXCEPTION 'Informe o índice do reajuste'; END IF;
  IF NOT EXISTS (SELECT 1 FROM contracts WHERE id = _contract_id) THEN RAISE EXCEPTION 'Contrato não encontrado'; END IF;
  SELECT coalesce(sum(coalesce(valor_mensal_medio, valor_contratual, 0)),0) INTO antes
    FROM billing_fronts WHERE contract_id = _contract_id AND ativo;
  IF antes <= 0 THEN RAISE EXCEPTION 'O contrato não tem valor mensal nas frentes ativas para reajustar'; END IF;
  fator := 1 + _percentual / 100;
  UPDATE billing_fronts SET
    valor_mensal_medio = round(coalesce(valor_mensal_medio, valor_contratual, 0) * fator, 2),
    aplicacao_reajuste = 'SIM', indice_reajuste = _indice,
    proximo_reajuste = (_data_aplicacao + interval '1 year')::date, updated_at = now()
  WHERE contract_id = _contract_id AND ativo;
  SELECT coalesce(sum(valor_mensal_medio),0) INTO depois FROM billing_fronts WHERE contract_id = _contract_id AND ativo;
  UPDATE contracts SET
    proximo_reajuste = (_data_aplicacao + interval '1 year')::date, indice_reajuste = _indice, aplicacao_reajuste = 'SIM',
    situacao_reajuste = 'APLICADO ' || to_char(_data_aplicacao, 'DD/MM/YYYY') || ' (' || replace(to_char(_percentual, 'FM990D00'), '.', ',') || '%)',
    updated_at = now()
  WHERE id = _contract_id;
  INSERT INTO contract_readjustments (contract_id, data_aplicacao, indice, percentual, valor_mensal_anterior, valor_mensal_novo, observacoes, created_by)
  VALUES (_contract_id, _data_aplicacao, btrim(_indice), _percentual, antes, depois, nullif(btrim(_observacoes),''), uid);
  RETURN depois;
END $function$;

CREATE OR REPLACE FUNCTION public.decide_bm_send(_measurement_id uuid, _aprovar boolean, _motivo text DEFAULT NULL::text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE m record; uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Faça login para continuar'; END IF;
  IF NOT public.has_role(uid, 'gerente_geral') THEN
    RAISE EXCEPTION 'Somente o gerente geral pode liberar ou recusar o envio do BM';
  END IF;
  SELECT * INTO m FROM measurements WHERE id = _measurement_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Medição não encontrada'; END IF;
  IF NOT public.user_can_access_contract(uid, m.contract_id) THEN RAISE EXCEPTION 'Medição de outra filial'; END IF;
  IF m.status <> 'aprovado' THEN
    RAISE EXCEPTION 'A medição precisa estar aprovada pelo gestor antes da liberação do envio';
  END IF;
  IF EXISTS (SELECT 1 FROM billing_cycles WHERE measurement_id = m.id AND bmm_enviado_em IS NOT NULL) THEN
    RAISE EXCEPTION 'Este BM já foi enviado ao cliente';
  END IF;
  IF NOT _aprovar AND coalesce(btrim(_motivo), '') = '' THEN
    RAISE EXCEPTION 'Informe o motivo da recusa';
  END IF;
  INSERT INTO bm_send_approvals (measurement_id, contract_id, decisao, valor_liquido_aprovado, motivo, decidido_por, decidido_em)
  VALUES (m.id, m.contract_id, CASE WHEN _aprovar THEN 'aprovado' ELSE 'recusado' END, coalesce(m.valor_liquido, 0), nullif(btrim(_motivo), ''), uid, now())
  ON CONFLICT (measurement_id) DO UPDATE SET
    decisao = EXCLUDED.decisao, valor_liquido_aprovado = EXCLUDED.valor_liquido_aprovado,
    motivo = EXCLUDED.motivo, decidido_por = EXCLUDED.decidido_por, decidido_em = EXCLUDED.decidido_em;
  RETURN CASE WHEN _aprovar THEN 'aprovado' ELSE 'recusado' END;
END $function$;