CREATE OR REPLACE FUNCTION public.manut_os_decidir_duplicada(_os uuid, _mantida uuid, _cancelar boolean, _motivo text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o public.manut_os%ROWTYPE; nid uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Faça login.'; END IF;
  IF _cancelar AND NOT public.tem_permissao(auth.uid(), 'manutencao_duplicidades', 'excluir') THEN RAISE EXCEPTION 'Seu perfil não pode cancelar O.S. repetidas.'; END IF;
  IF NOT _cancelar AND NOT public.tem_permissao(auth.uid(), 'manutencao_duplicidades', 'editar') THEN RAISE EXCEPTION 'Seu perfil não pode marcar O.S. como não repetida.'; END IF;
  IF coalesce(trim(_motivo), '') = '' THEN RAISE EXCEPTION 'Informe o motivo.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.manut_os x JOIN public.manut_veiculos v ON v.id = x.veiculo_id WHERE x.id = _os AND public.filial_visivel(auth.uid(), v.filial_id)) THEN RAISE EXCEPTION 'O.S. não encontrada.'; END IF;
  IF _mantida IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.manut_os x JOIN public.manut_veiculos v ON v.id = x.veiculo_id WHERE x.id = _mantida AND public.filial_visivel(auth.uid(), v.filial_id)) THEN RAISE EXCEPTION 'O.S. mantida não encontrada.'; END IF;
  IF _os = _mantida THEN RAISE EXCEPTION 'Escolha O.S. diferentes.'; END IF;
  SELECT * INTO o FROM public.manut_os WHERE id = _os FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.manut_os_duplicidades WHERE os_id = _os AND desfeito_em IS NULL) THEN RAISE EXCEPTION 'Esta O.S. já foi decidida.'; END IF;
  IF _cancelar AND o.status NOT IN ('aberta','em_execucao') THEN RAISE EXCEPTION 'Só O.S. aberta ou em execução pode ser cancelada como repetida.'; END IF;
  INSERT INTO public.manut_os_duplicidades (os_id, mantida_id, decisao, status_anterior, motivo, decidido_por)
  VALUES (_os, _mantida, CASE WHEN _cancelar THEN 'cancelar' ELSE 'manter' END, o.status, trim(_motivo), auth.uid()) RETURNING id INTO nid;
  IF _cancelar THEN UPDATE public.manut_os SET status = 'cancelada', observacoes = concat_ws(E'\n', nullif(observacoes, ''), 'Cancelada como repetida: ' || trim(_motivo)) WHERE id = _os; END IF;
  RETURN nid;
END $$;

CREATE OR REPLACE FUNCTION public.manut_os_desfazer_duplicada(_registro uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d public.manut_os_duplicidades%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Faça login.'; END IF;
  IF NOT public.tem_permissao(auth.uid(), 'manutencao_duplicidades', 'aprovar') THEN RAISE EXCEPTION 'Seu perfil não pode desfazer decisões de O.S. repetidas.'; END IF;
  SELECT * INTO d FROM public.manut_os_duplicidades WHERE id = _registro AND desfeito_em IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Registro não encontrado ou já desfeito.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.manut_os x JOIN public.manut_veiculos v ON v.id = x.veiculo_id WHERE x.id = d.os_id AND public.filial_visivel(auth.uid(), v.filial_id)) THEN RAISE EXCEPTION 'O.S. não encontrada.'; END IF;
  IF d.decisao = 'cancelar' THEN
    UPDATE public.manut_os SET status = coalesce(d.status_anterior, 'aberta') WHERE id = d.os_id AND status = 'cancelada';
  END IF;
  UPDATE public.manut_os_duplicidades SET desfeito_em = now(), desfeito_por = auth.uid() WHERE id = _registro;
END $$;
REVOKE EXECUTE ON FUNCTION public.manut_os_decidir_duplicada(uuid, uuid, boolean, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.manut_os_desfazer_duplicada(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manut_os_decidir_duplicada(uuid, uuid, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.manut_os_desfazer_duplicada(uuid) TO authenticated;