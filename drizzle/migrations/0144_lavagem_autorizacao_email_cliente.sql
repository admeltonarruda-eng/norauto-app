CREATE TABLE public.manut_lavagem_autorizacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  solicitacao_id uuid NOT NULL REFERENCES public.manut_solicitacoes(id) ON DELETE CASCADE,
  email text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  data_desejada date,
  expira_em timestamptz NOT NULL,
  enviado_em timestamptz,
  decidido_em timestamptz,
  decisao text CHECK (decisao IN ('autorizada','recusada')),
  motivo text,
  data_aprovada date,
  os_id uuid REFERENCES public.manut_os(id),
  ip text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX manut_lavagem_autorizacoes_sol ON public.manut_lavagem_autorizacoes(solicitacao_id);
GRANT SELECT ON public.manut_lavagem_autorizacoes TO authenticated;
GRANT ALL ON public.manut_lavagem_autorizacoes TO service_role;
ALTER TABLE public.manut_lavagem_autorizacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Vê autorizações de lavagem dos pedidos visíveis" ON public.manut_lavagem_autorizacoes FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_solicitacoes s WHERE s.id = solicitacao_id));

CREATE OR REPLACE FUNCTION public.manut_lavagem_aplicar(_aut uuid, _aprovar boolean, _motivo text, _data date, _ip text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a record; s record; _plano uuid; _os uuid; de record; para record;
BEGIN
  SELECT * INTO a FROM public.manut_lavagem_autorizacoes WHERE id = _aut FOR UPDATE;
  IF a.id IS NULL OR a.decidido_em IS NOT NULL OR a.expira_em < now() THEN RAISE EXCEPTION 'Link inválido, expirado ou já usado.'; END IF;
  SELECT * INTO s FROM public.manut_solicitacoes WHERE id = a.solicitacao_id FOR UPDATE;
  IF s.id IS NULL OR s.categoria <> 'Lavagem' OR s.os_id IS NOT NULL OR s.concluida_em IS NOT NULL THEN RAISE EXCEPTION 'Esta lavagem já foi decidida.'; END IF;
  SELECT * INTO de FROM public.manut_etapas WHERE id = s.etapa_id;
  IF NOT _aprovar THEN
    IF length(trim(coalesce(_motivo,''))) < 3 THEN RAISE EXCEPTION 'Informe o motivo da recusa.'; END IF;
    SELECT * INTO para FROM public.manut_etapas WHERE tipo='cancelada' AND ativo ORDER BY ordem LIMIT 1;
  ELSE
    IF _data IS NULL OR _data < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN RAISE EXCEPTION 'Informe uma data de lavagem a partir de hoje.'; END IF;
    SELECT id INTO _plano FROM public.manut_planos WHERE codigo='LAV' LIMIT 1;
    IF _plano IS NULL THEN RAISE EXCEPTION 'Plano de lavagem (LAV) não cadastrado.'; END IF;
    INSERT INTO public.manut_os (veiculo_id, planos, tipo, descricao, prioridade, data_agendada)
    VALUES (s.veiculo_id, ARRAY['LAV'], 'preventiva', 'Lavagem completa autorizada pelo cliente (' || a.email || ', protocolo ' || coalesce(s.protocolo,'—') || ')', 'normal', _data)
    RETURNING id INTO _os;
    INSERT INTO public.manut_os_itens (os_id, plano_codigo, ordem, codigo, descricao, acao)
    SELECT _os, 'LAV', i.ordem, i.codigo, i.descricao, i.acao FROM public.manut_plano_itens i WHERE i.plano_id = _plano ORDER BY i.ordem;
    SELECT * INTO para FROM public.manut_etapas WHERE tipo='normal' AND ativo AND nome ILIKE 'Agendad%' ORDER BY ordem LIMIT 1;
  END IF;
  PERFORM set_config('app.manut_mover', '1', true);
  UPDATE public.manut_solicitacoes SET os_id = coalesce(_os, os_id), data_agendada = CASE WHEN _aprovar THEN _data ELSE data_agendada END,
    etapa_id = coalesce(para.id, etapa_id), concluida_em = CASE WHEN para.tipo = 'cancelada' THEN now() ELSE concluida_em END WHERE id = s.id;
  PERFORM set_config('app.manut_mover', '', true);
  INSERT INTO public.manut_solicitacao_historico (solicitacao_id, acao, de_etapa, para_etapa, nota)
  VALUES (s.id, 'etapa', de.nome, coalesce(para.nome, de.nome),
    CASE WHEN _aprovar THEN 'Lavagem autorizada por ' || a.email || ' para ' || to_char(_data,'DD/MM/YYYY') ELSE 'Lavagem recusada por ' || a.email || ': ' || trim(_motivo) END);
  UPDATE public.manut_lavagem_autorizacoes SET decidido_em = now(), decisao = CASE WHEN _aprovar THEN 'autorizada' ELSE 'recusada' END,
    motivo = nullif(trim(coalesce(_motivo,'')),''), data_aprovada = CASE WHEN _aprovar THEN _data END, os_id = _os, ip = _ip WHERE id = a.id;
  RETURN _os;
END $$;
REVOKE ALL ON FUNCTION public.manut_lavagem_aplicar(uuid, boolean, text, date, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.manut_lavagem_aplicar(uuid, boolean, text, date, text) TO service_role;

CREATE OR REPLACE FUNCTION public.tg_lavagem_aut_imutavel() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Autorizações de lavagem não podem ser apagadas.'; END IF;
  IF OLD.decidido_em IS NOT NULL THEN RAISE EXCEPTION 'Autorização de lavagem já decidida não pode ser alterada.'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_lavagem_aut_imutavel() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER lavagem_aut_imutavel BEFORE UPDATE OR DELETE ON public.manut_lavagem_autorizacoes
  FOR EACH ROW WHEN (pg_trigger_depth() = 0) EXECUTE FUNCTION public.tg_lavagem_aut_imutavel();

REVOKE EXECUTE ON FUNCTION public.manut_lavagem_decidir(uuid, boolean, text, date) FROM authenticated;
COMMENT ON FUNCTION public.manut_lavagem_decidir(uuid, boolean, text, date) IS 'DEPRECATED: lavagem é autorizada pelo e-mail técnico do cliente (manut_lavagem_aplicar)';