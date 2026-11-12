CREATE OR REPLACE FUNCTION public.manut_os_para_esteira(_os uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _u uuid := auth.uid(); o record; _etapa uuid; _id uuid; _nome text;
BEGIN
  IF _u IS NULL OR NOT public.sgg_pode(_u) THEN RAISE EXCEPTION 'Sem permissão.'; END IF;
  SELECT os.*, mv.placa, mv.filial_id INTO o FROM public.manut_os os JOIN public.manut_veiculos mv ON mv.id = os.veiculo_id WHERE os.id = _os;
  IF o.id IS NULL OR NOT public.filial_visivel(_u, o.filial_id) THEN RAISE EXCEPTION 'O.S. não encontrada.'; END IF;
  SELECT id INTO _id FROM public.manut_solicitacoes WHERE os_id = _os LIMIT 1;
  IF _id IS NOT NULL THEN RETURN _id; END IF;
  SELECT id INTO _etapa FROM public.manut_etapas WHERE tipo = 'inicial' AND ativo ORDER BY ordem LIMIT 1;
  SELECT coalesce(nullif(p.full_name, ''), p.email) INTO _nome FROM public.profiles p WHERE p.id = _u;
  INSERT INTO public.manut_solicitacoes (veiculo_id, placa, filial_id, solicitante, solicitante_nome, descricao, categoria, km, etapa_id, os_id, prioridade, oficina)
  VALUES (o.veiculo_id, o.placa, o.filial_id, _u, _nome,
    CASE WHEN o.tipo = 'preventiva' THEN 'O.S. ' || o.numero || ' preventiva — planos ' || array_to_string(o.planos, ', ') ELSE 'O.S. ' || o.numero || ' corretiva — ' || coalesce(o.descricao, '') END,
    CASE WHEN o.tipo = 'preventiva' THEN 'Preventiva' ELSE coalesce(o.categoria, 'Outro') END,
    o.km_abertura, _etapa, _os, coalesce(o.prioridade, 'normal'), o.fornecedor)
  RETURNING id INTO _id;
  INSERT INTO public.manut_solicitacao_historico (solicitacao_id, acao, para_etapa, nota, autor)
  SELECT _id, 'criada', nome, 'Criada a partir da O.S. ' || o.numero, _u FROM public.manut_etapas WHERE id = _etapa;
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.manut_os_para_esteira(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manut_os_para_esteira(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.tg_manut_os_esteira() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _final uuid; _nome text; s record;
BEGIN
  IF NEW.status = 'concluida' AND OLD.status IS DISTINCT FROM 'concluida' THEN
    SELECT id, nome INTO _final, _nome FROM public.manut_etapas WHERE tipo = 'final' AND ativo ORDER BY ordem LIMIT 1;
    IF _final IS NULL THEN RETURN NEW; END IF;
    FOR s IN SELECT ms.id, e.nome AS de FROM public.manut_solicitacoes ms JOIN public.manut_etapas e ON e.id = ms.etapa_id
             WHERE ms.os_id = NEW.id AND e.tipo NOT IN ('final', 'cancelada') LOOP
      PERFORM set_config('app.manut_mover', '1', true);
      UPDATE public.manut_solicitacoes SET etapa_id = _final, concluida_em = now() WHERE id = s.id;
      PERFORM set_config('app.manut_mover', '', true);
      INSERT INTO public.manut_solicitacao_historico (solicitacao_id, acao, de_etapa, para_etapa, nota, autor)
      VALUES (s.id, 'movida', s.de, _nome, 'O.S. ' || NEW.numero || ' concluída', auth.uid());
    END LOOP;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_manut_os_esteira() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER manut_os_esteira AFTER UPDATE OF status ON public.manut_os FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_esteira();