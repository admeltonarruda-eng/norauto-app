CREATE POLICY rh_documento_ler ON public.sgg_documentos AS RESTRICTIVE FOR SELECT TO authenticated USING (public.tem_permissao(auth.uid(),'sgg','ver'));
CREATE POLICY rh_documento_criar ON public.sgg_documentos AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.tem_permissao(auth.uid(),'sgg','editar'));
CREATE POLICY rh_documento_editar ON public.sgg_documentos AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.tem_permissao(auth.uid(),'sgg','editar')) WITH CHECK (public.tem_permissao(auth.uid(),'sgg','editar'));
CREATE POLICY rh_documento_excluir ON public.sgg_documentos AS RESTRICTIVE FOR DELETE TO authenticated USING (public.tem_permissao(auth.uid(),'sgg','excluir'));
CREATE FUNCTION public.rh_sgg_arquivo_ler(_path text) RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND public.sgg_pode(auth.uid()) AND (
 (public.tem_permissao(auth.uid(),'sgg','ver') AND (
 EXISTS(SELECT 1 FROM public.sgg_documentos d WHERE d.arquivo_path=_path AND (
   (d.escopo='colaborador' AND split_part(_path,'/',1)='colaborador' AND split_part(_path,'/',2)=d.colaborador_id::text)
   OR (d.escopo='veiculo' AND split_part(_path,'/',1)='veiculo' AND split_part(_path,'/',2)=d.veiculo_id::text)
   OR (d.escopo='empresa' AND split_part(_path,'/',1)='empresa' AND split_part(_path,'/',2) IN ('empresa',d.filial_id::text))))
 OR EXISTS(SELECT 1 FROM public.sgg_colaboradores c WHERE c.foto_path=_path AND split_part(_path,'/',1)='fotos' AND split_part(_path,'/',2)=c.id::text)
 OR EXISTS(SELECT 1 FROM public.sgg_treinamento_participacoes p WHERE p.certificado_path=_path AND split_part(_path,'/',1)='treinamentos' AND split_part(_path,'/',2)=p.colaborador_id::text AND public.filial_visivel(auth.uid(),p.filial_id))
 OR EXISTS(SELECT 1 FROM public.sgg_acao_evidencias e JOIN public.sgg_acoes a ON a.id=e.acao_id WHERE e.arquivo_path=_path AND split_part(_path,'/',1)='acoes' AND split_part(_path,'/',2)=a.id::text)
 OR EXISTS(SELECT 1 FROM public.sgg_auditorias a WHERE a.arquivo_path=_path AND split_part(_path,'/',1)='auditorias')
 ))
 OR EXISTS(SELECT 1 FROM public.epi_fichas_importadas f WHERE f.arquivo_path=_path AND split_part(_path,'/',1)='epi-fichas' AND split_part(_path,'/',2)=f.colaborador_id::text)
 OR (split_part(_path,'/',1)='epi-itens' AND EXISTS(SELECT 1 FROM public.epi_itens i WHERE i.foto_path=_path AND split_part(_path,'/',2)=i.id::text))
 );
$$;
CREATE FUNCTION public.rh_sgg_arquivo_enviar(_path text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND public.sgg_pode(auth.uid()) AND (
 (public.tem_permissao(auth.uid(),'sgg','editar') AND (
 (split_part(_path,'/',1) IN ('colaborador','fotos','treinamentos') AND EXISTS(SELECT 1 FROM public.sgg_colaboradores c WHERE c.id::text=split_part(_path,'/',2) AND (public.ve_tudo(auth.uid()) OR c.filial_id IN (SELECT public.filiais_permitidas(auth.uid())))))
 OR (split_part(_path,'/',1)='veiculo' AND EXISTS(SELECT 1 FROM public.sgg_veiculos v WHERE v.id::text=split_part(_path,'/',2) AND (public.ve_tudo(auth.uid()) OR v.filial_id IN (SELECT public.filiais_permitidas(auth.uid())))))
 OR (split_part(_path,'/',1)='empresa' AND EXISTS(SELECT 1 FROM public.filiais f WHERE f.id::text=split_part(_path,'/',2) AND (public.ve_tudo(auth.uid()) OR f.id IN (SELECT public.filiais_permitidas(auth.uid())))))
 OR (split_part(_path,'/',1)='acoes' AND EXISTS(SELECT 1 FROM public.sgg_acoes a WHERE a.id::text=split_part(_path,'/',2) AND (public.ve_tudo(auth.uid()) OR a.filial_id IN (SELECT public.filiais_permitidas(auth.uid())))))
 OR (split_part(_path,'/',1)='auditorias' AND split_part(_path,'/',2) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$')
 ))
 OR (split_part(_path,'/',1)='epi-fichas' AND EXISTS(SELECT 1 FROM public.sgg_colaboradores c WHERE c.id::text=split_part(_path,'/',2) AND public.epi_colab_ok(c.id)))
 OR (split_part(_path,'/',1)='epi-itens' AND EXISTS(SELECT 1 FROM public.epi_itens i WHERE i.id::text=split_part(_path,'/',2)))
 );
$$;
REVOKE ALL ON FUNCTION public.rh_sgg_arquivo_ler(text),public.rh_sgg_arquivo_enviar(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rh_sgg_arquivo_ler(text),public.rh_sgg_arquivo_enviar(text) TO authenticated,service_role;
CREATE POLICY rh_sgg_arquivo_ler ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated USING (bucket_id<>'sgg-documentos' OR public.rh_sgg_arquivo_ler(name));
CREATE POLICY rh_sgg_arquivo_criar ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (bucket_id<>'sgg-documentos' OR (owner_id=auth.uid()::text AND public.rh_sgg_arquivo_enviar(name)));
CREATE POLICY rh_sgg_arquivo_editar ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated USING (bucket_id<>'sgg-documentos' OR (public.rh_sgg_arquivo_ler(name) AND public.tem_permissao(auth.uid(),'sgg','editar'))) WITH CHECK (bucket_id<>'sgg-documentos' OR (owner_id=auth.uid()::text AND public.rh_sgg_arquivo_enviar(name)));
CREATE POLICY rh_sgg_arquivo_excluir ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated USING (bucket_id<>'sgg-documentos' OR (public.rh_sgg_arquivo_ler(name) AND (split_part(name,'/',1)='epi-itens' OR public.tem_permissao(auth.uid(),'sgg','excluir'))));