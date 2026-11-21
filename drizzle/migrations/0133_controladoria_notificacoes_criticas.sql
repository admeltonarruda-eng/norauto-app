CREATE TABLE public.ctrl_notificacoes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 auditoria_id uuid NOT NULL UNIQUE REFERENCES public.ctrl_auditoria(id) ON DELETE CASCADE
);
GRANT SELECT ON public.ctrl_notificacoes TO authenticated;
GRANT ALL ON public.ctrl_notificacoes TO service_role;
ALTER TABLE public.ctrl_notificacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY ctrl_notificacoes_ler ON public.ctrl_notificacoes FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.ctrl_auditoria a WHERE a.id=auditoria_id));
CREATE TABLE public.ctrl_notificacao_leituras (
 notificacao_id uuid NOT NULL REFERENCES public.ctrl_notificacoes(id) ON DELETE CASCADE,
 user_id uuid NOT NULL,
 lida_em timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(notificacao_id,user_id)
);
GRANT SELECT,INSERT ON public.ctrl_notificacao_leituras TO authenticated;
GRANT ALL ON public.ctrl_notificacao_leituras TO service_role;
ALTER TABLE public.ctrl_notificacao_leituras ENABLE ROW LEVEL SECURITY;
CREATE POLICY ctrl_leituras_ler ON public.ctrl_notificacao_leituras FOR SELECT TO authenticated USING(user_id=auth.uid());
CREATE POLICY ctrl_leituras_inserir ON public.ctrl_notificacao_leituras FOR INSERT TO authenticated WITH CHECK(user_id=auth.uid() AND EXISTS(SELECT 1 FROM public.ctrl_notificacoes n WHERE n.id=notificacao_id));
CREATE FUNCTION public.ctrl_notificar_auditoria() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT NEW.historico_recuperado AND NEW.acao IN ('alterado','em_revisao','pendente','aprovado','rejeitado','exportado') THEN
 INSERT INTO public.ctrl_notificacoes(auditoria_id) VALUES(NEW.id) ON CONFLICT(auditoria_id) DO NOTHING;
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.ctrl_notificar_auditoria() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ctrl_notificar_auditoria() TO service_role;
CREATE TRIGGER ctrl_auditoria_notificar AFTER INSERT ON public.ctrl_auditoria FOR EACH ROW EXECUTE FUNCTION public.ctrl_notificar_auditoria();
CREATE INDEX ctrl_auditoria_notificacoes_data ON public.ctrl_auditoria(ocorreu_em DESC,id);
CREATE FUNCTION public.ctrl_registrar_exportacao(_importacao uuid,_evento uuid,_formato text,_origem text,_quantidade integer,_titulo text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE i public.ctrl_importacoes; u uuid:=auth.uid(); nome text;
BEGIN
 IF u IS NULL THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
 IF _evento IS NULL OR _formato IS NULL OR _formato NOT IN ('csv','xlsx','pdf','original') OR _origem IS NULL OR _origem NOT IN ('controladoria-auditoria','controladoria-revisao','controladoria-dre','controladoria-custo-mensal','controladoria-mobilizacao','controladoria-cronograma','controladoria-dados-origem','arquivo-original') OR _quantidade IS NULL OR _quantidade<0 OR _quantidade>1000000 OR _titulo IS NULL OR length(_titulo)>2000 THEN RAISE EXCEPTION 'Exportação inválida'; END IF;
 SELECT * INTO i FROM public.ctrl_importacoes WHERE id=_importacao;
 IF i.id IS NULL OR NOT public.tem_permissao(u,'controladoria_'||i.modulo,'ver') OR NOT public.contrato_filial_ok(u,i.filial_id,i.contract_id) THEN RAISE EXCEPTION 'Importação indisponível ou sem permissão'; END IF;
 SELECT full_name INTO nome FROM public.profiles WHERE id=u;
 INSERT INTO public.ctrl_auditoria(id,importacao_id,modulo,contract_id,filial_id,nome_arquivo,entidade,registro_id,acao,autor_id,autor_nome,ocorreu_em,depois)
 VALUES(_evento,i.id,i.modulo,i.contract_id,i.filial_id,i.nome_arquivo,'importacao',i.id,'exportado',u,nome,now(),jsonb_build_object('formato',_formato,'origem',_origem,'quantidade',_quantidade,'recorte_informado',_titulo,'resultado',CASE WHEN _formato='original' THEN 'arquivo_disponibilizado' ELSE 'geracao_concluida_no_navegador' END)) ON CONFLICT(id) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.ctrl_registrar_exportacao(uuid,uuid,text,text,integer,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ctrl_registrar_exportacao(uuid,uuid,text,text,integer,text) TO authenticated,service_role;
CREATE FUNCTION public.ctrl_consultar_notificacoes(_limite integer DEFAULT 50) RETURNS TABLE(id uuid,importacao_id uuid,modulo text,acao text,autor_id uuid,autor_nome text,ocorreu_em timestamptz,nome_arquivo text,alerta_id text,depois jsonb,total bigint) LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
 SELECT n.id,a.importacao_id,a.modulo,a.acao,a.autor_id,a.autor_nome,a.ocorreu_em,a.nome_arquivo,a.alerta_id,a.depois,count(*) OVER()
 FROM public.ctrl_notificacoes n JOIN public.ctrl_auditoria a ON a.id=n.auditoria_id
 WHERE NOT EXISTS(SELECT 1 FROM public.ctrl_notificacao_leituras l WHERE l.notificacao_id=n.id AND l.user_id=auth.uid())
 ORDER BY a.ocorreu_em DESC,n.id LIMIT least(greatest(coalesce(_limite,50),1),50);
$$;
REVOKE ALL ON FUNCTION public.ctrl_consultar_notificacoes(integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ctrl_consultar_notificacoes(integer) TO authenticated,service_role;
COMMENT ON TABLE public.ctrl_notificacoes IS 'Avisos de novos eventos críticos; acesso dinâmico pela RLS da auditoria, sem duplicar conteúdo por destinatário';
COMMENT ON FUNCTION public.ctrl_registrar_exportacao(uuid,uuid,text,text,integer,text) IS 'Identidade e horário do servidor; quantidade/recorte reportados pelo navegador; nunca comprova armazenamento local do arquivo';