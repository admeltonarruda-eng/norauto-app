CREATE FUNCTION public.rh_documento_vinculo(_escopo text,_colaborador uuid,_veiculo uuid,_acao text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND public.sgg_pode(auth.uid()) AND public.tem_permissao(auth.uid(),'sgg',_acao) AND CASE
 WHEN _escopo='colaborador' THEN _veiculo IS NULL AND EXISTS(SELECT 1 FROM public.sgg_colaboradores c WHERE c.id=_colaborador AND (public.ve_tudo(auth.uid()) OR (c.filial_id IN (SELECT public.filiais_permitidas(auth.uid())) AND (_acao<>'ver' OR c.filial_id IN (SELECT public.filiais_efetivas(auth.uid()))))))
 WHEN _escopo='veiculo' THEN _colaborador IS NULL AND EXISTS(SELECT 1 FROM public.sgg_veiculos v WHERE v.id=_veiculo AND (public.ve_tudo(auth.uid()) OR (v.filial_id IN (SELECT public.filiais_permitidas(auth.uid())) AND (_acao<>'ver' OR v.filial_id IN (SELECT public.filiais_efetivas(auth.uid()))))))
 WHEN _escopo='empresa' THEN _colaborador IS NULL AND _veiculo IS NULL
 ELSE false END;
$$;
REVOKE ALL ON FUNCTION public.rh_documento_vinculo(text,uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rh_documento_vinculo(text,uuid,uuid,text) TO authenticated,service_role;
CREATE POLICY rh_documento_vinculo_ler ON public.sgg_documentos AS RESTRICTIVE FOR SELECT TO authenticated USING(public.rh_documento_vinculo(escopo,colaborador_id,veiculo_id,'ver'));
CREATE POLICY rh_documento_vinculo_criar ON public.sgg_documentos AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(public.rh_documento_vinculo(escopo,colaborador_id,veiculo_id,'editar'));
CREATE POLICY rh_documento_vinculo_editar ON public.sgg_documentos AS RESTRICTIVE FOR UPDATE TO authenticated USING(public.rh_documento_vinculo(escopo,colaborador_id,veiculo_id,'editar')) WITH CHECK(public.rh_documento_vinculo(escopo,colaborador_id,veiculo_id,'editar'));
CREATE POLICY rh_documento_vinculo_excluir ON public.sgg_documentos AS RESTRICTIVE FOR DELETE TO authenticated USING(public.rh_documento_vinculo(escopo,colaborador_id,veiculo_id,'excluir'));