CREATE OR REPLACE FUNCTION public.rh_sgg_arquivo_ler(_path text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH referencias AS (
 SELECT public.tem_permissao(auth.uid(),'sgg','ver') AND public.rh_documento_vinculo(d.escopo,d.colaborador_id,d.veiculo_id,'ver') AND public.filial_visivel(auth.uid(),d.filial_id) AND (
 (d.escopo='colaborador' AND split_part(_path,'/',1)='colaborador' AND split_part(_path,'/',2)=d.colaborador_id::text)
 OR (d.escopo='veiculo' AND split_part(_path,'/',1)='veiculo' AND split_part(_path,'/',2)=d.veiculo_id::text)
 OR (d.escopo='empresa' AND split_part(_path,'/',1)='empresa' AND split_part(_path,'/',2) IN ('empresa',d.filial_id::text))) AS permitido
 FROM public.sgg_documentos d WHERE d.arquivo_path=_path
 UNION ALL
 SELECT public.tem_permissao(auth.uid(),'sgg','ver') AND public.filial_visivel(auth.uid(),c.filial_id) AND split_part(_path,'/',1)='fotos' AND split_part(_path,'/',2)=c.id::text FROM public.sgg_colaboradores c WHERE c.foto_path=_path
 UNION ALL
 SELECT public.tem_permissao(auth.uid(),'sgg','ver') AND public.filial_visivel(auth.uid(),p.filial_id) AND public.filial_visivel(auth.uid(),c.filial_id) AND split_part(_path,'/',1)='treinamentos' AND split_part(_path,'/',2)=p.colaborador_id::text FROM public.sgg_treinamento_participacoes p JOIN public.sgg_colaboradores c ON c.id=p.colaborador_id WHERE p.certificado_path=_path
 UNION ALL
 SELECT public.tem_permissao(auth.uid(),'sgg','ver') AND public.filial_visivel(auth.uid(),a.filial_id) AND split_part(_path,'/',1)='acoes' AND split_part(_path,'/',2)=a.id::text FROM public.sgg_acao_evidencias e JOIN public.sgg_acoes a ON a.id=e.acao_id WHERE e.arquivo_path=_path
 UNION ALL
 SELECT public.tem_permissao(auth.uid(),'sgg','ver') AND public.contrato_na_filial(auth.uid(),a.contract_id) AND split_part(_path,'/',1)='auditorias' FROM public.sgg_auditorias a WHERE a.arquivo_path=_path
 UNION ALL
 SELECT public.epi_colab_ok(f.colaborador_id) AND split_part(_path,'/',1)='epi-fichas' AND split_part(_path,'/',2)=f.colaborador_id::text FROM public.epi_fichas_importadas f WHERE f.arquivo_path=_path
 UNION ALL
 SELECT split_part(_path,'/',1)='epi-itens' AND split_part(_path,'/',2)=i.id::text FROM public.epi_itens i WHERE i.foto_path=_path
 )
 SELECT auth.uid() IS NOT NULL AND public.sgg_pode(auth.uid()) AND coalesce((SELECT bool_and(coalesce(permitido,false)) FROM referencias),false);
$$;
COMMENT ON FUNCTION public.rh_sgg_arquivo_ler(text) IS 'Boolean current-caller authorization for every referencing record; definer execution intentionally detects inaccessible duplicate links and never returns protected content.';