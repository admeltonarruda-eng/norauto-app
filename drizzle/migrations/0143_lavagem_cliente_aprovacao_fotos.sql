ALTER TABLE public.manut_os_fotos ADD COLUMN IF NOT EXISTS posicao text
  CHECK (posicao IS NULL OR posicao IN ('frente','lateral_esquerda','lateral_direita','traseira','chassi','painel','interna'));

CREATE OR REPLACE FUNCTION public.manut_lavagem_decidir(_solicitacao uuid, _aprovar boolean, _motivo text, _data date)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE _u uuid := auth.uid(); s record; _plano record; _os uuid; _agendada uuid; _cancelada uuid;
BEGIN
  IF _u IS NULL OR NOT (public.has_role(_u,'admin') OR public.has_role(_u,'gerente_geral') OR public.has_role(_u,'gestor')) THEN
    RAISE EXCEPTION 'Só gestor, gerente geral ou admin aprovam lavagens.';
  END IF;
  SELECT * INTO s FROM public.manut_solicitacoes WHERE id = _solicitacao;
  IF s.id IS NULL THEN RAISE EXCEPTION 'Solicitação não encontrada ou sem acesso.'; END IF;
  IF s.categoria <> 'Lavagem' THEN RAISE EXCEPTION 'Esta solicitação não é de lavagem.'; END IF;
  IF s.os_id IS NOT NULL OR s.concluida_em IS NOT NULL THEN RAISE EXCEPTION 'Esta lavagem já foi decidida.'; END IF;
  IF NOT _aprovar THEN
    IF length(trim(coalesce(_motivo,''))) < 3 THEN RAISE EXCEPTION 'Informe o motivo da recusa.'; END IF;
    SELECT id INTO _cancelada FROM public.manut_etapas WHERE tipo='cancelada' AND ativo ORDER BY ordem LIMIT 1;
    PERFORM public.manut_mover_solicitacao(_solicitacao, _cancelada, 'Lavagem recusada: ' || trim(_motivo));
    RETURN NULL;
  END IF;
  IF _data IS NULL OR _data < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN RAISE EXCEPTION 'Informe uma data de lavagem a partir de hoje.'; END IF;
  SELECT id, codigo INTO _plano FROM public.manut_planos WHERE codigo='LAV' LIMIT 1;
  IF _plano.id IS NULL THEN RAISE EXCEPTION 'Plano de lavagem (LAV) não cadastrado.'; END IF;
  INSERT INTO public.manut_os (veiculo_id, planos, tipo, descricao, created_by, prioridade, data_agendada)
  SELECT s.veiculo_id, ARRAY['LAV'], 'preventiva', 'Lavagem completa pedida pelo cliente (protocolo ' || coalesce(s.protocolo,'—') || ')' || CASE WHEN nullif(trim(coalesce(_motivo,'')),'') IS NOT NULL THEN ' — ' || trim(_motivo) ELSE '' END, _u, 'normal', _data
  RETURNING id INTO _os;
  INSERT INTO public.manut_os_itens (os_id, plano_codigo, ordem, codigo, descricao, acao)
  SELECT _os, 'LAV', i.ordem, i.codigo, i.descricao, i.acao FROM public.manut_plano_itens i WHERE i.plano_id = _plano.id ORDER BY i.ordem;
  UPDATE public.manut_solicitacoes SET os_id = _os, data_agendada = _data WHERE id = _solicitacao;
  SELECT id INTO _agendada FROM public.manut_etapas WHERE tipo='normal' AND ativo AND nome ILIKE 'Agendad%' ORDER BY ordem LIMIT 1;
  IF _agendada IS NOT NULL THEN PERFORM public.manut_mover_solicitacao(_solicitacao, _agendada, 'Lavagem aprovada para ' || to_char(_data,'DD/MM/YYYY')); END IF;
  INSERT INTO public.manut_solicitacao_historico (solicitacao_id, acao, nota, autor) VALUES (_solicitacao, 'nota', 'Lavagem aprovada — O.S. criada para ' || to_char(_data,'DD/MM/YYYY'), _u);
  RETURN _os;
END $$;
REVOKE ALL ON FUNCTION public.manut_lavagem_decidir(uuid, boolean, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manut_lavagem_decidir(uuid, boolean, text, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.tg_manut_os_lavagem_conclusao() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _n int;
BEGIN
  IF NEW.status = 'concluida' AND OLD.status IS DISTINCT FROM 'concluida' AND NEW.tipo = 'preventiva'
     AND coalesce(array_length(NEW.planos,1),0) > 0 AND NEW.planos <@ ARRAY['LAV'] THEN
    SELECT count(DISTINCT (momento, posicao)) INTO _n FROM public.manut_os_fotos
     WHERE os_id = NEW.id AND momento IN ('antes','depois') AND posicao IS NOT NULL;
    IF _n < 14 THEN RAISE EXCEPTION 'Lavagem incompleta: faltam fotos de antes/depois (frente, 2 laterais, traseira, chassi, painel e interna). Enviadas %/14.', _n; END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_manut_os_lavagem_conclusao() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER manut_os_lavagem_conclusao BEFORE UPDATE OF status ON public.manut_os
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_lavagem_conclusao();