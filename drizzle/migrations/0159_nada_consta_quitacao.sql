ALTER TABLE public.nada_consta_declaracoes ADD COLUMN measurement_id uuid REFERENCES public.measurements(id) ON DELETE SET NULL;
ALTER TABLE public.nada_consta_declaracoes ADD COLUMN quitacao_id uuid;
CREATE INDEX nada_consta_decl_med_idx ON public.nada_consta_declaracoes (measurement_id);

CREATE TABLE public.nada_consta_quitacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  assinado_por uuid NOT NULL DEFAULT auth.uid(),
  assinante_nome text,
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  competencia text NOT NULL CHECK (competencia ~ '^\d{4}-\d{2}$'),
  mes_referencia text NOT NULL,
  notas jsonb NOT NULL,
  sha256 text NOT NULL
);
CREATE INDEX nada_consta_quit_idx ON public.nada_consta_quitacoes (contract_id, competencia, created_at DESC);
GRANT SELECT ON public.nada_consta_quitacoes TO authenticated;
GRANT ALL ON public.nada_consta_quitacoes TO service_role;
ALTER TABLE public.nada_consta_quitacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ver quitações" ON public.nada_consta_quitacoes FOR SELECT TO authenticated
  USING (public.user_can_access_contract(auth.uid(), contract_id));

-- Insert direto não é mais permitido: tudo passa pela RPC que confere pendências e quitação.
DROP POLICY IF EXISTS "Emitir declaração nada consta" ON public.nada_consta_declaracoes;
REVOKE INSERT ON public.nada_consta_declaracoes FROM authenticated;

CREATE OR REPLACE FUNCTION public.nada_consta_notas_mes_anterior(_contract uuid, _competencia text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'ciclo', b.id, 'documento', coalesce(b.documento_tipo||' ','') || coalesce(b.documento_numero,'(sem número)'),
      'nf_emitida_em', b.nf_emitida_em, 'valor_faturado', b.valor_faturado, 'valor_pago', b.valor_pago, 'pago_em', b.pago_em,
      'pendente', (b.nf_emitida_em IS NULL OR b.pago_em IS NULL OR coalesce(b.valor_pago,0) < coalesce(b.valor_faturado,0) - 0.01),
      'motivo', CASE WHEN b.nf_emitida_em IS NULL THEN 'NF não emitida'
                     WHEN b.pago_em IS NULL THEN 'Sem pagamento registrado'
                     WHEN coalesce(b.valor_pago,0) < coalesce(b.valor_faturado,0) - 0.01 THEN 'Pago a menor' END
    ) ORDER BY b.documento_numero), '[]'::jsonb)
  FROM billing_cycles b
  WHERE b.contract_id = _contract
    AND date_trunc('month', b.competencia) = (to_date(_competencia || '-01','YYYY-MM-DD') - interval '1 month')
    AND (user_can_access_contract(auth.uid(), _contract) OR auth.uid() IS NULL)
$$;
REVOKE ALL ON FUNCTION public.nada_consta_notas_mes_anterior(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nada_consta_notas_mes_anterior(uuid,text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.nada_consta_montar(_contract uuid, _competencia text, _versao int, _motivo text, _origem text, _user uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c record; k record; q record; meses text[] := ARRAY['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date; emp text; emp_cnpj text; t text; d jsonb; nid uuid; notas jsonb; med uuid;
BEGIN
  SELECT * INTO k FROM nada_consta_config WHERE contract_id = _contract AND ativo;
  IF NOT FOUND THEN RAISE EXCEPTION 'Contrato sem configuração ativa de nada consta'; END IF;
  notas := nada_consta_notas_mes_anterior(_contract, _competencia);
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(notas) n WHERE (n->>'pendente')::boolean) THEN
    RAISE EXCEPTION 'Há notas do mês anterior pendentes de quitação; emissão bloqueada'; END IF;
  SELECT * INTO q FROM nada_consta_quitacoes WHERE contract_id=_contract AND competencia=_competencia ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Quitação do mês anterior ainda não assinada'; END IF;
  IF (SELECT coalesce(jsonb_agg(x->>'ciclo' ORDER BY x->>'ciclo'),'[]') FROM jsonb_array_elements(notas) x)
     IS DISTINCT FROM (SELECT coalesce(jsonb_agg(x->>'ciclo' ORDER BY x->>'ciclo'),'[]') FROM jsonb_array_elements(q.notas) x) THEN
    RAISE EXCEPTION 'As notas do mês anterior mudaram depois da assinatura; assine a quitação novamente'; END IF;
  SELECT contratada, cnpj, empresa_norauto, numero_contrato INTO c FROM contracts WHERE id = _contract;
  SELECT id INTO med FROM measurements WHERE contract_id=_contract AND to_char(periodo_fim,'YYYY-MM')=_competencia ORDER BY created_at DESC LIMIT 1;
  emp := upper(coalesce(nullif(btrim(c.empresa_norauto),''),'NORAUTO RENT A CAR S/C LTDA'));
  emp_cnpj := CASE WHEN emp LIKE '%LOG%' THEN NULL ELSE '83.368.837/0001-15' END;
  t := 'DECLARAÇÃO DE NADA CONSTA DE DÉBITOS' || E'\n\n' ||
    'A ' || emp || coalesce(', inscrita no CNPJ nº ' || emp_cnpj, '') || ', na qualidade de Contratada, declara, para os devidos fins, que todos os valores devidos pela ' ||
    upper(c.contratada) || coalesce(', com estabelecimento ' || nullif(btrim(k.endereco_cliente),''), '') || ', decorrentes do ' || k.objeto ||
    ', vinculado à Ordem de Compra/Acordo de Compra nº ' || k.oc || ', encontram-se integralmente pagos e liquidados até a presente data.' || E'\n\n' ||
    'Em razão disso, nada mais é devido pela Contratante à Contratada, a qualquer título, em relação ao objeto acima identificado, inexistindo saldos, parcelas pendentes ou valores de qualquer natureza em aberto.' || E'\n\n' ||
    'A presente declaração é emitida exclusivamente quanto aos valores e ao período acima indicados, não abrangendo obrigações vencidas após a data de sua emissão.' || E'\n\n' ||
    k.cidade || ', ' || extract(day from hoje)::int || ' de ' || meses[extract(month from hoje)::int] || ' de ' || extract(year from hoje)::int || '.';
  d := jsonb_build_object('empresa', emp, 'empresa_cnpj', emp_cnpj, 'cliente', c.contratada, 'cliente_cnpj', c.cnpj, 'contrato', c.numero_contrato, 'oc', k.oc, 'cidade', k.cidade, 'objeto', k.objeto, 'endereco', k.endereco_cliente,
    'quitacao', jsonb_build_object('assinante', q.assinante_nome, 'assinado_em', q.created_at, 'mes_referencia', q.mes_referencia, 'notas', jsonb_array_length(q.notas), 'sha256', q.sha256));
  INSERT INTO nada_consta_declaracoes (emitido_por, origem, contract_id, competencia, versao, motivo_reemissao, data_emissao, dados, texto, sha256, measurement_id, quitacao_id)
  VALUES (_user, _origem, _contract, _competencia, _versao, _motivo, hoje, d, t, encode(sha256(convert_to(t,'UTF8')),'hex'), med, q.id) RETURNING id INTO nid;
  RETURN nid;
END $$;
REVOKE ALL ON FUNCTION public.nada_consta_montar(uuid,text,int,text,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nada_consta_montar(uuid,text,int,text,text,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.nada_consta_assinar_quitacao(_contract uuid, _competencia text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE notas jsonb; qid uuid; nome text; decl uuid; ref text;
BEGIN
  IF NOT (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'gerente_geral')) OR NOT user_can_access_contract(auth.uid(), _contract) THEN
    RAISE EXCEPTION 'Sem permissão para assinar a quitação deste contrato'; END IF;
  IF _competencia !~ '^\d{4}-\d{2}$' THEN RAISE EXCEPTION 'Competência inválida'; END IF;
  notas := nada_consta_notas_mes_anterior(_contract, _competencia);
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(notas) n WHERE (n->>'pendente')::boolean) THEN
    RAISE EXCEPTION 'Há notas do mês anterior pendentes; registre os pagamentos antes de assinar'; END IF;
  ref := to_char(to_date(_competencia||'-01','YYYY-MM-DD') - interval '1 month','YYYY-MM');
  SELECT full_name INTO nome FROM profiles WHERE id = auth.uid();
  INSERT INTO nada_consta_quitacoes (assinado_por, assinante_nome, contract_id, competencia, mes_referencia, notas, sha256)
  VALUES (auth.uid(), nome, _contract, _competencia, ref, notas, encode(sha256(convert_to(_contract::text||_competencia||notas::text||auth.uid()::text||now()::text,'UTF8')),'hex'))
  RETURNING id INTO qid;
  -- BM do mês já enviado e ainda sem declaração: gera agora.
  IF EXISTS (SELECT 1 FROM nada_consta_config WHERE contract_id=_contract AND ativo)
     AND NOT EXISTS (SELECT 1 FROM nada_consta_declaracoes WHERE contract_id=_contract AND competencia=_competencia)
     AND EXISTS (SELECT 1 FROM measurement_dispatches md JOIN measurements m ON m.id=md.measurement_id
                 WHERE md.contract_id=_contract AND md.status='enviado' AND to_char(m.periodo_fim,'YYYY-MM')=_competencia) THEN
    decl := nada_consta_montar(_contract, _competencia, 1, NULL, 'automatico', NULL);
  END IF;
  RETURN jsonb_build_object('quitacao_id', qid, 'declaracao_id', decl);
END $$;
REVOKE ALL ON FUNCTION public.nada_consta_assinar_quitacao(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nada_consta_assinar_quitacao(uuid,text) TO authenticated;