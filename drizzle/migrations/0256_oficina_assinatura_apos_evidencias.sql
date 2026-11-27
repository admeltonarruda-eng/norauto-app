CREATE OR REPLACE FUNCTION public.oficina_assinatura_solicitar(_servico uuid,_papel text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid:=auth.uid(); s public.manut_oficina_servicos; t text; a public.manut_os_assinaturas;
BEGIN
 SELECT * INTO s FROM public.manut_oficina_servicos WHERE id=_servico FOR UPDATE;
 IF s.id IS NULL OR u IS NULL OR NOT public.oficina_gestor(u,s.os_id,'editar') THEN RAISE EXCEPTION 'Sem permissão para solicitar assinatura.'; END IF;
 SELECT tipo INTO t FROM public.manut_os WHERE id=s.os_id;
 IF (t='preventiva' AND _papel NOT IN ('lider','assistente','responsavel')) OR (t<>'preventiva' AND _papel NOT IN ('mecanico','responsavel')) THEN RAISE EXCEPTION 'Papel de assinatura não previsto nesta O.S.'; END IF;
 IF s.perfil_executor='lavador' THEN RAISE EXCEPTION 'Lavador registra evidências; assinaturas oficiais seguem os responsáveis da O.S.'; END IF;
 IF s.status<>'aguardando_validacao' THEN RAISE EXCEPTION 'Envie o serviço e as evidências para validação antes de solicitar assinatura.'; END IF;
 SELECT * INTO a FROM public.manut_os_assinaturas WHERE os_id=s.os_id AND papel=_papel AND revogado_em IS NULL ORDER BY criado_em DESC LIMIT 1;
 IF a.id IS NOT NULL AND (lower(trim(a.nome))<>lower(trim(s.executor_nome)) OR (a.assinado_em IS NULL AND a.expira_em<=now()) OR (a.assinado_em IS NOT NULL AND a.assinado_em<s.entregue_em)) THEN RAISE EXCEPTION 'Já existe solicitação para este papel ou assinatura anterior ao envio atual; revise as assinaturas na O.S. antes de substituir.'; END IF;
 IF a.id IS NULL THEN SELECT * INTO a FROM public.manut_os_link_assinatura(s.os_id,_papel,s.executor_nome,NULL,7); END IF;
 UPDATE public.manut_oficina_servicos SET assinatura_id=a.id WHERE id=s.id;
 INSERT INTO public.manut_oficina_historico(servico_id,revisao,acao,autor_id,detalhes) VALUES(s.id,s.revisao,'assinatura_solicitada',u,jsonb_build_object('assinatura_id',a.id,'papel',_papel));
END $$;
REVOKE EXECUTE ON FUNCTION public.oficina_assinatura_solicitar(uuid,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.oficina_assinatura_solicitar(uuid,text) TO authenticated,service_role;