CREATE TABLE public.manut_oficina_servicos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), os_id uuid NOT NULL REFERENCES public.manut_os(id), compra_item_id uuid REFERENCES public.manut_os_compra_itens(id), checklist_item_id uuid REFERENCES public.manut_os_itens(id), executor_id uuid NOT NULL, executor_nome text NOT NULL, perfil_executor text NOT NULL CHECK (perfil_executor IN ('mecanico','lavador','terceiro')), fornecedor text, descricao text NOT NULL, prazo date, status text NOT NULL DEFAULT 'designado' CHECK (status IN ('designado','em_execucao','aguardando_validacao','ajustes','validado','cancelado')), execucao text NOT NULL DEFAULT '', resultado text NOT NULL DEFAULT '', medicao text NOT NULL DEFAULT '', revisao integer NOT NULL DEFAULT 1, assinatura_id uuid REFERENCES public.manut_os_assinaturas(id), criado_por uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), entregue_em timestamptz, validado_por uuid, validado_em timestamptz, CHECK (validado_por IS NULL OR validado_por <> executor_id)
);
GRANT SELECT ON public.manut_oficina_servicos TO authenticated;
GRANT ALL ON public.manut_oficina_servicos TO service_role;
ALTER TABLE public.manut_oficina_servicos ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.oficina_gestor(_uid uuid, _os uuid, _acao text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.tem_permissao(_uid,'oficina',_acao) AND public.tem_permissao(_uid,'manutencao',_acao) AND (public.has_role(_uid,'admin') OR public.has_role(_uid,'gestor') OR public.has_role(_uid,'gerente_geral')) AND EXISTS (SELECT 1 FROM public.manut_os o JOIN public.manut_veiculos v ON v.id=o.veiculo_id WHERE o.id=_os AND public.contrato_filial_ok(_uid,v.filial_id,o.contract_id));
$$;
REVOKE EXECUTE ON FUNCTION public.oficina_gestor(uuid,uuid,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.oficina_gestor(uuid,uuid,text) TO authenticated,service_role;
CREATE POLICY oficina_servicos_ler ON public.manut_oficina_servicos FOR SELECT TO authenticated USING ((executor_id=(select auth.uid()) AND (select public.tem_permissao((select auth.uid()),'oficina','ver'))) OR public.oficina_gestor((select auth.uid()),os_id,'ver'));
CREATE INDEX oficina_servicos_executor ON public.manut_oficina_servicos(executor_id,created_at desc);
CREATE INDEX oficina_servicos_os ON public.manut_oficina_servicos(os_id,created_at desc);
CREATE INDEX oficina_servicos_compra ON public.manut_oficina_servicos(compra_item_id);
CREATE INDEX oficina_servicos_checklist ON public.manut_oficina_servicos(checklist_item_id);
CREATE INDEX oficina_servicos_assinatura ON public.manut_oficina_servicos(assinatura_id);
CREATE TABLE public.manut_oficina_evidencias (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), servico_id uuid NOT NULL REFERENCES public.manut_oficina_servicos(id), foto_id uuid NOT NULL REFERENCES public.manut_os_fotos(id), revisao integer NOT NULL, arquivo_nome text NOT NULL, mime text NOT NULL, bytes integer NOT NULL CHECK(bytes>0 AND bytes<=10485760), sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'), autor_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(servico_id,sha256)
);
GRANT SELECT ON public.manut_oficina_evidencias TO authenticated;
GRANT ALL ON public.manut_oficina_evidencias TO service_role;
ALTER TABLE public.manut_oficina_evidencias ENABLE ROW LEVEL SECURITY;
CREATE POLICY oficina_evidencias_ler ON public.manut_oficina_evidencias FOR SELECT TO authenticated USING (servico_id IN (SELECT id FROM public.manut_oficina_servicos));
CREATE INDEX oficina_evidencias_servico ON public.manut_oficina_evidencias(servico_id,created_at);
CREATE INDEX oficina_evidencias_foto ON public.manut_oficina_evidencias(foto_id);
CREATE TABLE public.manut_oficina_historico (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), servico_id uuid NOT NULL REFERENCES public.manut_oficina_servicos(id), revisao integer NOT NULL, acao text NOT NULL, autor_id uuid NOT NULL, detalhes jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.manut_oficina_historico TO authenticated;
GRANT ALL ON public.manut_oficina_historico TO service_role;
ALTER TABLE public.manut_oficina_historico ENABLE ROW LEVEL SECURITY;
CREATE POLICY oficina_historico_ler ON public.manut_oficina_historico FOR SELECT TO authenticated USING (servico_id IN (SELECT id FROM public.manut_oficina_servicos));
CREATE INDEX oficina_historico_servico ON public.manut_oficina_historico(servico_id,created_at desc);
CREATE OR REPLACE FUNCTION public.oficina_servico_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'O serviço permanece como histórico. Cancele em vez de excluir.'; END IF;
 IF TG_OP='UPDATE' AND OLD.status IN ('validado','cancelado') THEN RAISE EXCEPTION 'Serviço encerrado e imutável.'; END IF;
 IF EXISTS(SELECT 1 FROM public.manut_os WHERE id=NEW.os_id AND status IN ('concluida','cancelada')) THEN RAISE EXCEPTION 'O.S. encerrada: serviço bloqueado.'; END IF;
 NEW.updated_at=now(); RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.oficina_servico_guard() FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.oficina_servico_guard() TO service_role;
CREATE TRIGGER oficina_servico_guard BEFORE INSERT OR UPDATE OR DELETE ON public.manut_oficina_servicos FOR EACH ROW EXECUTE FUNCTION public.oficina_servico_guard();
CREATE OR REPLACE FUNCTION public.oficina_imutavel() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN RAISE EXCEPTION 'Registro de evidência/histórico imutável.'; END $$;
REVOKE EXECUTE ON FUNCTION public.oficina_imutavel() FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.oficina_imutavel() TO service_role;
CREATE TRIGGER oficina_historico_imutavel BEFORE UPDATE OR DELETE ON public.manut_oficina_historico FOR EACH ROW EXECUTE FUNCTION public.oficina_imutavel();
CREATE TRIGGER oficina_evidencias_imutavel BEFORE UPDATE OR DELETE ON public.manut_oficina_evidencias FOR EACH ROW EXECUTE FUNCTION public.oficina_imutavel();
CREATE OR REPLACE FUNCTION public.oficina_servico_criar(_os uuid,_executor uuid,_perfil text,_compra uuid DEFAULT NULL,_checklist uuid DEFAULT NULL,_fornecedor text DEFAULT NULL,_prazo date DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid:=auth.uid(); s uuid; d text; n text;
BEGIN
 IF u IS NULL OR NOT public.oficina_gestor(u,_os,'editar') THEN RAISE EXCEPTION 'Sem permissão para atribuir serviços nesta O.S.'; END IF;
 IF _perfil NOT IN ('mecanico','lavador','terceiro') THEN RAISE EXCEPTION 'Perfil de execução inválido.'; END IF;
 IF NOT public.tem_permissao(_executor,'oficina','ver') THEN RAISE EXCEPTION 'Executor sem acesso liberado ao Portal da Oficina.'; END IF;
 SELECT coalesce(nullif(full_name,''),email) INTO n FROM public.profiles WHERE id=_executor;
 IF n IS NULL THEN RAISE EXCEPTION 'Conta do executor não encontrada.'; END IF;
 IF _compra IS NOT NULL AND _checklist IS NOT NULL THEN RAISE EXCEPTION 'Selecione uma única origem do serviço.'; END IF;
 IF _compra IS NOT NULL THEN SELECT i.descricao INTO d FROM public.manut_os_compra_itens i JOIN public.manut_os_orcamentos o ON o.id=i.orcamento_id WHERE i.id=_compra AND i.os_id=_os AND i.tipo='servico' AND o.escolhido AND o.oc_numero IS NOT NULL;
 ELSIF _checklist IS NOT NULL THEN SELECT descricao INTO d FROM public.manut_os_itens WHERE id=_checklist AND os_id=_os;
 ELSIF _perfil='lavador' AND EXISTS(SELECT 1 FROM public.manut_os WHERE id=_os AND 'LAV'=ANY(planos)) THEN d:='Lavagem completa'; END IF;
 IF d IS NULL THEN RAISE EXCEPTION 'Serviço não pertence ao checklist/compra aprovada desta O.S.'; END IF;
 IF EXISTS(SELECT 1 FROM public.manut_oficina_servicos WHERE os_id=_os AND executor_id=_executor AND compra_item_id IS NOT DISTINCT FROM _compra AND checklist_item_id IS NOT DISTINCT FROM _checklist AND status<>'cancelado') THEN RAISE EXCEPTION 'Este serviço já está atribuído a esta pessoa.'; END IF;
 INSERT INTO public.manut_oficina_servicos(os_id,compra_item_id,checklist_item_id,executor_id,executor_nome,perfil_executor,fornecedor,descricao,prazo,criado_por) VALUES(_os,_compra,_checklist,_executor,n,_perfil,nullif(left(trim(_fornecedor),200),''),d,_prazo,u) RETURNING id INTO s;
 INSERT INTO public.manut_oficina_historico(servico_id,revisao,acao,autor_id,detalhes) VALUES(s,1,'atribuido',u,jsonb_build_object('executor_id',_executor,'executor_nome',n,'perfil',_perfil,'descricao',d,'prazo',_prazo)); RETURN s;
END $$;
REVOKE EXECUTE ON FUNCTION public.oficina_servico_criar(uuid,uuid,text,uuid,uuid,text,date) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.oficina_servico_criar(uuid,uuid,text,uuid,uuid,text,date) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.oficina_servico_acao(_servico uuid,_acao text,_execucao text DEFAULT '',_resultado text DEFAULT '',_medicao text DEFAULT '',_motivo text DEFAULT '') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid:=auth.uid(); s public.manut_oficina_servicos; nova text; falta boolean; snap jsonb;
BEGIN
 SELECT * INTO s FROM public.manut_oficina_servicos WHERE id=_servico FOR UPDATE;
 IF s.id IS NULL OR u IS NULL THEN RAISE EXCEPTION 'Serviço não encontrado.'; END IF;
 IF s.status IN ('validado','cancelado') THEN RAISE EXCEPTION 'Serviço encerrado e imutável.'; END IF;
 IF _acao IN ('iniciar','rascunho','enviar') THEN
  IF s.executor_id<>u OR NOT public.tem_permissao(u,'oficina','editar') THEN RAISE EXCEPTION 'Somente o executor designado pode registrar a execução.'; END IF;
  IF s.status NOT IN ('designado','em_execucao','ajustes') THEN RAISE EXCEPTION 'Serviço em conferência: aguarde a decisão.'; END IF;
  IF length(_execucao)>5000 OR length(_resultado)>1000 OR length(_medicao)>1000 THEN RAISE EXCEPTION 'Texto excede o limite.'; END IF;
  nova:='em_execucao';
  IF _acao='enviar' THEN
   IF length(trim(_execucao))<3 OR length(trim(_resultado))<2 THEN RAISE EXCEPTION 'Informe execução e resultado do serviço.'; END IF;
   IF s.perfil_executor='lavador' THEN
    SELECT EXISTS(SELECT 1 FROM unnest(ARRAY['frente','lateral_esquerda','lateral_direita','traseira','chassi','painel','interna']) p CROSS JOIN unnest(ARRAY['antes','depois']) m WHERE NOT EXISTS(SELECT 1 FROM public.manut_oficina_evidencias e JOIN public.manut_os_fotos f ON f.id=e.foto_id WHERE e.servico_id=s.id AND f.posicao=p AND f.momento=m)) INTO falta;
   ELSE
    SELECT NOT(EXISTS(SELECT 1 FROM public.manut_oficina_evidencias e JOIN public.manut_os_fotos f ON f.id=e.foto_id WHERE e.servico_id=s.id AND f.momento='antes') AND EXISTS(SELECT 1 FROM public.manut_oficina_evidencias e JOIN public.manut_os_fotos f ON f.id=e.foto_id WHERE e.servico_id=s.id AND f.momento='depois')) INTO falta;
   END IF;
   IF falta THEN RAISE EXCEPTION 'Complete as evidências de antes e depois deste serviço.'; END IF;
   nova:='aguardando_validacao';
  END IF;
  UPDATE public.manut_oficina_servicos SET status=nova,execucao=trim(_execucao),resultado=trim(_resultado),medicao=trim(_medicao),entregue_em=CASE WHEN _acao='enviar' THEN now() ELSE entregue_em END WHERE id=s.id;
 ELSIF _acao IN ('validar','devolver','cancelar') THEN
  IF NOT public.oficina_gestor(u,s.os_id,CASE WHEN _acao='cancelar' THEN 'editar' ELSE 'aprovar' END) THEN RAISE EXCEPTION 'Sem permissão para decidir este serviço.'; END IF;
  IF s.executor_id=u THEN RAISE EXCEPTION 'O executor não pode validar/devolver o próprio serviço.'; END IF;
  IF _acao<>'cancelar' AND s.status<>'aguardando_validacao' THEN RAISE EXCEPTION 'O serviço ainda não foi enviado para validação.'; END IF;
  IF _acao IN ('devolver','cancelar') AND length(trim(_motivo))<3 THEN RAISE EXCEPTION 'Informe o motivo da decisão.'; END IF;
  IF length(_motivo)>2000 THEN RAISE EXCEPTION 'Motivo excede o limite.'; END IF;
  nova:=CASE _acao WHEN 'validar' THEN 'validado' WHEN 'devolver' THEN 'ajustes' ELSE 'cancelado' END;
  UPDATE public.manut_oficina_servicos SET status=nova,revisao=revisao+CASE WHEN _acao='devolver' THEN 1 ELSE 0 END,validado_por=CASE WHEN _acao='validar' THEN u ELSE NULL END,validado_em=CASE WHEN _acao='validar' THEN now() ELSE NULL END WHERE id=s.id;
 ELSE RAISE EXCEPTION 'Ação inválida.'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',e.id,'sha256',e.sha256,'foto_id',e.foto_id,'revisao',e.revisao)),'[]'::jsonb) INTO snap FROM public.manut_oficina_evidencias e WHERE e.servico_id=s.id;
 INSERT INTO public.manut_oficina_historico(servico_id,revisao,acao,autor_id,detalhes) VALUES(s.id,s.revisao,_acao,u,jsonb_build_object('status_anterior',s.status,'status',nova,'motivo',trim(_motivo),'execucao',CASE WHEN _acao IN ('iniciar','rascunho','enviar') THEN trim(_execucao) ELSE s.execucao END,'resultado',CASE WHEN _acao IN ('iniciar','rascunho','enviar') THEN trim(_resultado) ELSE s.resultado END,'medicao',CASE WHEN _acao IN ('iniciar','rascunho','enviar') THEN trim(_medicao) ELSE s.medicao END,'evidencias',snap));
END $$;
REVOKE EXECUTE ON FUNCTION public.oficina_servico_acao(uuid,text,text,text,text,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.oficina_servico_acao(uuid,text,text,text,text,text) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.oficina_evidencia_registrar(_servico uuid,_usuario uuid,_path text,_nome text,_mime text,_bytes integer,_hash text,_momento text,_posicao text DEFAULT NULL,_legenda text DEFAULT '') RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.manut_oficina_servicos; f uuid; e uuid;
BEGIN
 SELECT * INTO s FROM public.manut_oficina_servicos WHERE id=_servico FOR UPDATE;
 IF s.id IS NULL OR s.executor_id<>_usuario OR NOT public.tem_permissao(_usuario,'oficina','editar') OR s.status NOT IN ('designado','em_execucao','ajustes') THEN RAISE EXCEPTION 'Serviço não disponível para envio de evidência.'; END IF;
 IF EXISTS(SELECT 1 FROM public.manut_os WHERE id=s.os_id AND status IN ('concluida','cancelada')) THEN RAISE EXCEPTION 'O.S. encerrada.'; END IF;
 IF _path NOT LIKE s.os_id::text || '/fotos/oficina-' || s.id::text || '/r' || s.revisao::text || '-%' THEN RAISE EXCEPTION 'Arquivo fora da pasta deste serviço/revisão.'; END IF;
 IF _momento NOT IN ('antes','depois') OR _mime NOT IN ('image/jpeg','image/png','image/webp') OR _bytes NOT BETWEEN 1 AND 10485760 OR _hash !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Evidência inválida.'; END IF;
 IF s.perfil_executor='lavador' AND (_posicao IS NULL OR _posicao NOT IN ('frente','lateral_esquerda','lateral_direita','traseira','chassi','painel','interna')) THEN RAISE EXCEPTION 'Informe a posição da lavagem.'; END IF;
 IF s.perfil_executor<>'lavador' AND _posicao IS NOT NULL THEN RAISE EXCEPTION 'Posição permitida apenas na lavagem.'; END IF;
 IF length(_nome)>200 OR length(_legenda)>1000 THEN RAISE EXCEPTION 'Descrição de arquivo excede o limite.'; END IF;
 INSERT INTO public.manut_os_fotos(os_id,compra_item_id,momento,posicao,arquivo_path,legenda,created_by) VALUES(s.os_id,s.compra_item_id,_momento,_posicao,_path,s.descricao || ' — ' || left(_legenda,1000),_usuario) RETURNING id INTO f;
 INSERT INTO public.manut_oficina_evidencias(servico_id,foto_id,revisao,arquivo_nome,mime,bytes,sha256,autor_id) VALUES(s.id,f,s.revisao,_nome,_mime,_bytes,_hash,_usuario) RETURNING id INTO e;
 INSERT INTO public.manut_oficina_historico(servico_id,revisao,acao,autor_id,detalhes) VALUES(s.id,s.revisao,'evidencia',_usuario,jsonb_build_object('evidencia_id',e,'foto_id',f,'momento',_momento,'posicao',_posicao,'sha256',_hash,'arquivo_nome',_nome)); RETURN e;
END $$;
REVOKE EXECUTE ON FUNCTION public.oficina_evidencia_registrar(uuid,uuid,text,text,text,integer,text,text,text,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.oficina_evidencia_registrar(uuid,uuid,text,text,text,integer,text,text,text,text) TO service_role;