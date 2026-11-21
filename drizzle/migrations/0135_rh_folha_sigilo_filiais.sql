CREATE FUNCTION public.rh_folha_global(_acao text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT auth.uid() IS NOT NULL AND public.tem_permissao(auth.uid(),'folha',_acao) AND public.ve_tudo(auth.uid()); $$;
CREATE FUNCTION public.rh_folha_colaborador(_colaborador uuid,_acao text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND public.tem_permissao(auth.uid(),'folha',_acao) AND (public.ve_tudo(auth.uid()) OR EXISTS(SELECT 1 FROM public.sgg_colaboradores c WHERE c.id=_colaborador AND c.filial_id IS NOT NULL AND c.filial_id IN (SELECT public.filiais_permitidas(auth.uid())) AND (_acao<>'ver' OR c.filial_id IN (SELECT public.filiais_efetivas(auth.uid())))));
$$;
CREATE FUNCTION public.rh_folha_funcionario(_funcionario uuid,_acao text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.folha_funcionarios f WHERE f.id=_funcionario AND public.rh_folha_colaborador(f.colaborador_id,_acao)); $$;
CREATE FUNCTION public.rh_folha_comprovante(_funcionario uuid,_extras uuid[],_competencia uuid,_acao text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.rh_folha_global(_acao) OR (auth.uid() IS NOT NULL AND _funcionario IS NOT NULL AND public.rh_folha_funcionario(_funcionario,_acao) AND EXISTS(SELECT 1 FROM public.folha_funcionarios f WHERE f.id=_funcionario AND f.competencia_id=_competencia) AND NOT EXISTS(SELECT 1 FROM unnest(coalesce(_extras,ARRAY[]::uuid[])) x WHERE NOT EXISTS(SELECT 1 FROM public.folha_funcionarios f WHERE f.id=x AND f.competencia_id=_competencia AND public.rh_folha_funcionario(f.id,_acao))));
$$;
CREATE FUNCTION public.rh_folha_tomador(_tomador uuid,_acao text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.rh_folha_global(_acao) OR (auth.uid() IS NOT NULL AND public.tem_permissao(auth.uid(),'folha',_acao) AND EXISTS(SELECT 1 FROM public.folha_tomadores t JOIN public.contracts c ON c.id=t.contract_id WHERE t.id=_tomador AND ((c.filial_id IN (SELECT public.filiais_permitidas(auth.uid()))) OR EXISTS(SELECT 1 FROM public.contract_filiais cf WHERE cf.contract_id=c.id AND cf.filial_id IN (SELECT public.filiais_permitidas(auth.uid())))) AND (_acao<>'ver' OR public.contrato_filial_ok(auth.uid(),c.filial_id,c.id))));
$$;
CREATE FUNCTION public.rh_folha_competencia_visivel(_competencia uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT public.rh_folha_global('ver') OR EXISTS(SELECT 1 FROM public.folha_funcionarios f WHERE f.competencia_id=_competencia AND public.rh_folha_colaborador(f.colaborador_id,'ver')); $$;
REVOKE ALL ON FUNCTION public.rh_folha_global(text),public.rh_folha_colaborador(uuid,text),public.rh_folha_funcionario(uuid,text),public.rh_folha_comprovante(uuid,uuid[],uuid,text),public.rh_folha_tomador(uuid,text),public.rh_folha_competencia_visivel(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rh_folha_global(text),public.rh_folha_colaborador(uuid,text),public.rh_folha_funcionario(uuid,text),public.rh_folha_comprovante(uuid,uuid[],uuid,text),public.rh_folha_tomador(uuid,text),public.rh_folha_competencia_visivel(uuid) TO authenticated,service_role;
CREATE VIEW public.rh_folha_competencias WITH (security_barrier=true) AS SELECT id,empresa,competencia,etapa,data_fechamento,fechada_em,fechada_por,encerrada_em,CASE WHEN public.rh_folha_global('ver') THEN observacoes ELSE NULL::text END AS observacoes,created_at FROM public.folha_competencias WHERE public.rh_folha_competencia_visivel(id);
REVOKE ALL ON public.rh_folha_competencias FROM PUBLIC,anon;
GRANT SELECT ON public.rh_folha_competencias TO authenticated,service_role;
COMMENT ON VIEW public.rh_folha_competencias IS 'Authorized payroll period headers only; restricted users never receive shared observations. Owner execution is intentional: explicit current-caller authorization and security barrier protect the underlying consolidated table.';
CREATE POLICY rh_sigilo_leitura ON public.folha_funcionarios AS RESTRICTIVE FOR SELECT TO authenticated USING (public.rh_folha_colaborador(colaborador_id,'ver'));
CREATE POLICY rh_sigilo_insercao ON public.folha_funcionarios AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.rh_folha_colaborador(colaborador_id,'editar'));
CREATE POLICY rh_sigilo_atualizacao ON public.folha_funcionarios AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.rh_folha_colaborador(colaborador_id,'editar')) WITH CHECK (public.rh_folha_colaborador(colaborador_id,'editar'));
CREATE POLICY rh_sigilo_exclusao ON public.folha_funcionarios AS RESTRICTIVE FOR DELETE TO authenticated USING (public.rh_folha_colaborador(colaborador_id,'editar'));
CREATE POLICY rh_sigilo_leitura ON public.folha_comprovantes AS RESTRICTIVE FOR SELECT TO authenticated USING (public.rh_folha_comprovante(funcionario_id,funcionarios_extra,competencia_id,'ver'));
CREATE POLICY rh_sigilo_insercao ON public.folha_comprovantes AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.rh_folha_comprovante(funcionario_id,funcionarios_extra,competencia_id,'editar'));
CREATE POLICY rh_sigilo_atualizacao ON public.folha_comprovantes AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.rh_folha_comprovante(funcionario_id,funcionarios_extra,competencia_id,'editar')) WITH CHECK (public.rh_folha_comprovante(funcionario_id,funcionarios_extra,competencia_id,'editar'));
CREATE POLICY rh_sigilo_exclusao ON public.folha_comprovantes AS RESTRICTIVE FOR DELETE TO authenticated USING (public.rh_folha_comprovante(funcionario_id,funcionarios_extra,competencia_id,'editar'));
CREATE POLICY rh_sigilo_leitura ON public.folha_lancamentos AS RESTRICTIVE FOR SELECT TO authenticated USING (public.rh_folha_funcionario(funcionario_id,'ver'));
CREATE POLICY rh_sigilo_insercao ON public.folha_lancamentos AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.rh_folha_funcionario(funcionario_id,'editar'));
CREATE POLICY rh_sigilo_atualizacao ON public.folha_lancamentos AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.rh_folha_funcionario(funcionario_id,'editar')) WITH CHECK (public.rh_folha_funcionario(funcionario_id,'editar'));
CREATE POLICY rh_sigilo_exclusao ON public.folha_lancamentos AS RESTRICTIVE FOR DELETE TO authenticated USING (public.rh_folha_funcionario(funcionario_id,'editar'));
CREATE POLICY rh_sigilo_leitura ON public.folha_rateios AS RESTRICTIVE FOR SELECT TO authenticated USING (public.rh_folha_funcionario(funcionario_id,'ver') AND public.rh_folha_tomador(tomador_id,'ver'));
CREATE POLICY rh_sigilo_insercao ON public.folha_rateios AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.rh_folha_funcionario(funcionario_id,'editar') AND public.rh_folha_tomador(tomador_id,'editar'));
CREATE POLICY rh_sigilo_atualizacao ON public.folha_rateios AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.rh_folha_funcionario(funcionario_id,'editar') AND public.rh_folha_tomador(tomador_id,'editar')) WITH CHECK (public.rh_folha_funcionario(funcionario_id,'editar') AND public.rh_folha_tomador(tomador_id,'editar'));
CREATE POLICY rh_sigilo_exclusao ON public.folha_rateios AS RESTRICTIVE FOR DELETE TO authenticated USING (public.rh_folha_funcionario(funcionario_id,'editar') AND public.rh_folha_tomador(tomador_id,'editar'));
CREATE POLICY rh_sigilo_leitura ON public.folha_tomadores AS RESTRICTIVE FOR SELECT TO authenticated USING (public.rh_folha_tomador(id,'ver'));
CREATE POLICY rh_sigilo_insercao ON public.folha_tomadores AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.rh_folha_global('editar'));
CREATE POLICY rh_sigilo_atualizacao ON public.folha_tomadores AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.rh_folha_tomador(id,'editar')) WITH CHECK (public.rh_folha_global('editar'));
CREATE POLICY rh_sigilo_exclusao ON public.folha_tomadores AS RESTRICTIVE FOR DELETE TO authenticated USING (public.rh_folha_tomador(id,'editar'));
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['folha_competencias','folha_importacoes','folha_ocorrencias','folha_auditoria'] LOOP
 EXECUTE format('CREATE POLICY rh_sigilo_leitura ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated USING (public.rh_folha_global(''ver''))',t);
 IF t<>'folha_auditoria' THEN
 EXECUTE format('CREATE POLICY rh_sigilo_insercao ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.rh_folha_global(''editar''))',t);
 EXECUTE format('CREATE POLICY rh_sigilo_atualizacao ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.rh_folha_global(''editar'') OR public.rh_folha_global(''aprovar'')) WITH CHECK (public.rh_folha_global(''editar'') OR public.rh_folha_global(''aprovar''))',t);
 EXECUTE format('CREATE POLICY rh_sigilo_exclusao ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (public.rh_folha_global(''editar''))',t);
 END IF; END LOOP;
 FOREACH t IN ARRAY ARRAY['folha_rubricas','folha_empresa_correcoes'] LOOP
 EXECUTE format('CREATE POLICY rh_sigilo_insercao ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.rh_folha_global(''editar''))',t);
 EXECUTE format('CREATE POLICY rh_sigilo_atualizacao ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.rh_folha_global(''editar'')) WITH CHECK (public.rh_folha_global(''editar''))',t);
 EXECUTE format('CREATE POLICY rh_sigilo_exclusao ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (public.rh_folha_global(''editar''))',t);
 END LOOP;
END $$;
CREATE POLICY rh_sigilo_leitura ON public.folha_empresa_correcoes AS RESTRICTIVE FOR SELECT TO authenticated USING (public.rh_folha_global('ver'));
CREATE POLICY rh_sigilo_arquivos ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated USING (bucket_id<>'folha-documentos' OR public.rh_folha_global('ver')) WITH CHECK (bucket_id<>'folha-documentos' OR public.rh_folha_global('editar'));
CREATE OR REPLACE FUNCTION public.folha_mudar_etapa(_competencia uuid, _etapa text, _motivo text DEFAULT NULL::text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE c public.folha_competencias; ordem text[] := ARRAY['preparacao','importacao','validacao','fechamento','comprovantes','distribuicao','encerrada']; i_old int; i_new int; n int;
BEGIN
  IF NOT public.rh_folha_global('ver') THEN RAISE EXCEPTION 'Competência indisponível ou sem acesso completo.'; END IF;
  SELECT * INTO c FROM public.folha_competencias WHERE id = _competencia FOR UPDATE;
  IF c.id IS NULL THEN RAISE EXCEPTION 'Competência não encontrada.'; END IF;
  i_old := array_position(ordem, c.etapa); i_new := array_position(ordem, _etapa);
  IF i_new IS NULL THEN RAISE EXCEPTION 'Etapa inválida.'; END IF;
  IF NOT public.tem_permissao(auth.uid(), 'folha', CASE WHEN i_new >= 5 OR i_new < i_old THEN 'aprovar' ELSE 'editar' END) THEN RAISE EXCEPTION 'Sem permissão para esta etapa.'; END IF;
  IF i_new < i_old AND length(trim(coalesce(_motivo,''))) < 5 THEN RAISE EXCEPTION 'Informe o motivo para reabrir.'; END IF;
  IF i_new > i_old + 1 THEN RAISE EXCEPTION 'Avance uma etapa por vez.'; END IF;
  IF i_new >= 5 AND i_old < 5 THEN
    SELECT count(*) INTO n FROM public.folha_ocorrencias WHERE competencia_id = c.id AND gravidade = 'critica' AND status = 'aberta';
    IF n > 0 THEN RAISE EXCEPTION 'Há % pendência(s) crítica(s) em aberto: resolva ou justifique antes de fechar.', n; END IF;
    SELECT count(*) INTO n FROM public.folha_funcionarios WHERE competencia_id = c.id AND tomador_id IS NULL;
    IF n > 0 THEN RAISE EXCEPTION 'Há % colaborador(es) sem tomador.', n; END IF;
    SELECT count(*) INTO n FROM (SELECT funcionario_id FROM public.folha_rateios r JOIN public.folha_funcionarios f ON f.id = r.funcionario_id WHERE f.competencia_id = c.id GROUP BY 1 HAVING abs(sum(percentual) - 100) > 0.01) x;
    IF n > 0 THEN RAISE EXCEPTION 'Há % rateio(s) que não somam 100%%.', n; END IF;
    SELECT count(*) INTO n FROM public.folha_funcionarios WHERE competencia_id = c.id;
    IF n = 0 THEN RAISE EXCEPTION 'Importe a folha antes de fechar.'; END IF;
  END IF;
  UPDATE public.folha_competencias SET etapa = _etapa,
    fechada_em = CASE WHEN i_new >= 5 AND i_old < 5 THEN now() WHEN i_new < 5 THEN NULL ELSE fechada_em END,
    fechada_por = CASE WHEN i_new >= 5 AND i_old < 5 THEN auth.uid() WHEN i_new < 5 THEN NULL ELSE fechada_por END,
    encerrada_em = CASE WHEN _etapa = 'encerrada' THEN now() ELSE NULL END,
    observacoes = CASE WHEN i_new < i_old THEN concat_ws(E'\n', observacoes, to_char(now(),'DD/MM/YYYY') || ' reaberta para ' || _etapa || ': ' || _motivo) ELSE observacoes END
  WHERE id = c.id;
END $function$;