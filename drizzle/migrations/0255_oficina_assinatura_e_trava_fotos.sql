CREATE UNIQUE INDEX oficina_atribuicao_unica ON public.manut_oficina_servicos(os_id,executor_id,coalesce(compra_item_id,'00000000-0000-0000-0000-000000000000'::uuid),coalesce(checklist_item_id,'00000000-0000-0000-0000-000000000000'::uuid)) WHERE status<>'cancelado';
CREATE OR REPLACE FUNCTION public.oficina_foto_preservar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF EXISTS(SELECT 1 FROM public.manut_oficina_evidencias WHERE foto_id=OLD.id) THEN RAISE EXCEPTION 'Foto vinculada ao Portal da Oficina: evidência imutável.'; END IF; IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END $$;
REVOKE EXECUTE ON FUNCTION public.oficina_foto_preservar() FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.oficina_foto_preservar() TO service_role;
CREATE TRIGGER oficina_foto_preservar BEFORE UPDATE OR DELETE ON public.manut_os_fotos FOR EACH ROW EXECUTE FUNCTION public.oficina_foto_preservar();
CREATE OR REPLACE FUNCTION public.oficina_assinatura_solicitar(_servico uuid,_papel text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid:=auth.uid(); s public.manut_oficina_servicos; t text; a public.manut_os_assinaturas;
BEGIN
 SELECT * INTO s FROM public.manut_oficina_servicos WHERE id=_servico FOR UPDATE;
 IF s.id IS NULL OR u IS NULL OR NOT public.oficina_gestor(u,s.os_id,'editar') THEN RAISE EXCEPTION 'Sem permissão para solicitar assinatura.'; END IF;
 SELECT tipo INTO t FROM public.manut_os WHERE id=s.os_id;
 IF (t='preventiva' AND _papel NOT IN ('lider','assistente','responsavel')) OR (t<>'preventiva' AND _papel NOT IN ('mecanico','responsavel')) THEN RAISE EXCEPTION 'Papel de assinatura não previsto nesta O.S.'; END IF;
 IF s.perfil_executor='lavador' THEN RAISE EXCEPTION 'Lavador registra evidências; assinaturas oficiais seguem os responsáveis da O.S.'; END IF;
 SELECT * INTO a FROM public.manut_os_assinaturas WHERE os_id=s.os_id AND papel=_papel AND revogado_em IS NULL ORDER BY criado_em DESC LIMIT 1;
 IF a.id IS NOT NULL AND (lower(trim(a.nome))<>lower(trim(s.executor_nome)) OR (a.assinado_em IS NULL AND a.expira_em<=now())) THEN RAISE EXCEPTION 'Já existe solicitação para este papel; revise as assinaturas na O.S. antes de substituir.'; END IF;
 IF a.id IS NULL THEN SELECT * INTO a FROM public.manut_os_link_assinatura(s.os_id,_papel,s.executor_nome,NULL,7); END IF;
 UPDATE public.manut_oficina_servicos SET assinatura_id=a.id WHERE id=s.id;
 INSERT INTO public.manut_oficina_historico(servico_id,revisao,acao,autor_id,detalhes) VALUES(s.id,s.revisao,'assinatura_solicitada',u,jsonb_build_object('assinatura_id',a.id,'papel',_papel));
END $$;
REVOKE EXECUTE ON FUNCTION public.oficina_assinatura_solicitar(uuid,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.oficina_assinatura_solicitar(uuid,text) TO authenticated,service_role;