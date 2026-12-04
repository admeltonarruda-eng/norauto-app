CREATE TABLE public.sgg_ranking_anexos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ranking_id uuid NOT NULL REFERENCES public.sgg_rankings(id),
 arquivo_nome text NOT NULL, arquivo_path text NOT NULL UNIQUE, created_by uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.sgg_ranking_modelo_eventos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), modelo_id uuid NOT NULL REFERENCES public.sgg_ranking_modelos(id),
 tipo text NOT NULL, snapshot jsonb NOT NULL, usuario_id uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.sgg_ranking_anexos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sgg_ranking_modelo_eventos ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.sgg_ranking_anexos,public.sgg_ranking_modelo_eventos TO authenticated;
CREATE POLICY ranking_anexo_ler ON public.sgg_ranking_anexos FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.sgg_rankings r WHERE r.id=ranking_id));
CREATE POLICY ranking_modelo_evento_ler ON public.sgg_ranking_modelo_eventos FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.sgg_ranking_modelos m WHERE m.id=modelo_id));
CREATE FUNCTION public.sgg_ranking_modelo_log() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 INSERT INTO public.sgg_ranking_modelo_eventos(modelo_id,tipo,snapshot) VALUES(NEW.id,CASE WHEN TG_OP='INSERT' THEN 'publicado' ELSE 'desativado' END,to_jsonb(NEW));
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.sgg_ranking_modelo_log() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER ranking_modelo_log AFTER INSERT OR UPDATE ON public.sgg_ranking_modelos FOR EACH ROW EXECUTE FUNCTION public.sgg_ranking_modelo_log();
CREATE FUNCTION public.sgg_ranking_modelo_desativar(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE m public.sgg_ranking_modelos%ROWTYPE;
BEGIN
 SELECT * INTO m FROM public.sgg_ranking_modelos WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR NOT public.sgg_pode(auth.uid()) OR NOT public.tem_permissao(auth.uid(),'sgg','editar') THEN RAISE EXCEPTION 'Modelo indisponível.'; END IF;
 IF m.contract_id IS NULL THEN
  IF NOT(public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral')) THEN RAISE EXCEPTION 'Somente gestão altera catálogo global.'; END IF;
 ELSIF NOT public.sgg_ranking_acesso(m.contract_id,'editar') THEN RAISE EXCEPTION 'Sem acesso ao modelo.'; END IF;
 UPDATE public.sgg_ranking_modelos SET ativo=false WHERE id=_id;
END $$;
CREATE FUNCTION public.sgg_ranking_anexo_registrar(_ranking uuid,_nome text,_path text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.sgg_rankings%ROWTYPE; novo uuid;
BEGIN
 SELECT * INTO r FROM public.sgg_rankings WHERE id=_ranking FOR UPDATE;
 IF NOT FOUND OR r.status<>'rascunho' OR NOT public.sgg_ranking_acesso(r.contract_id,'editar') THEN RAISE EXCEPTION 'Sem permissão para anexar.'; END IF;
 IF split_part(_path,'/',1)<>_ranking::text OR split_part(_path,'/',2)<>auth.uid()::text OR trim(_nome)='' THEN RAISE EXCEPTION 'Caminho de arquivo inválido.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='sgg-ranking-documentos' AND name=_path AND owner_id=auth.uid()::text) THEN RAISE EXCEPTION 'Arquivo não encontrado.'; END IF;
 INSERT INTO public.sgg_ranking_anexos(ranking_id,arquivo_nome,arquivo_path) VALUES(_ranking,_nome,_path) RETURNING id INTO novo;
 INSERT INTO public.sgg_ranking_eventos(ranking_id,tipo,depois) VALUES(_ranking,'anexo',jsonb_build_object('nome',_nome,'path',_path));
 RETURN novo;
END $$;
REVOKE ALL ON FUNCTION public.sgg_ranking_modelo_desativar(uuid),public.sgg_ranking_anexo_registrar(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sgg_ranking_modelo_desativar(uuid),public.sgg_ranking_anexo_registrar(uuid,text,text) TO authenticated;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 VALUES('sgg-ranking-documentos','sgg-ranking-documentos',false,20971520,ARRAY['application/pdf','image/jpeg','image/png','image/webp','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','text/csv']) ON CONFLICT(id) DO NOTHING;
CREATE POLICY ranking_storage_ler ON storage.objects FOR SELECT TO authenticated USING(bucket_id='sgg-ranking-documentos' AND EXISTS(SELECT 1 FROM public.sgg_ranking_anexos a WHERE a.arquivo_path=name));
CREATE POLICY ranking_storage_enviar ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='sgg-ranking-documentos' AND owner_id=auth.uid()::text AND EXISTS(SELECT 1 FROM public.sgg_rankings r WHERE r.id::text=split_part(name,'/',1) AND split_part(name,'/',2)=auth.uid()::text AND r.status='rascunho' AND public.sgg_ranking_acesso(r.contract_id,'editar')));
-- Políticas restritivas impedem que policies permissivas legadas de outros módulos abram este bucket.
CREATE POLICY ranking_storage_isolar_ler ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated USING(bucket_id<>'sgg-ranking-documentos' OR EXISTS(SELECT 1 FROM public.sgg_ranking_anexos a WHERE a.arquivo_path=name));
CREATE POLICY ranking_storage_isolar_enviar ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(bucket_id<>'sgg-ranking-documentos' OR (owner_id=auth.uid()::text AND EXISTS(SELECT 1 FROM public.sgg_rankings r WHERE r.id::text=split_part(name,'/',1) AND split_part(name,'/',2)=auth.uid()::text AND r.status='rascunho' AND public.sgg_ranking_acesso(r.contract_id,'editar'))));
CREATE POLICY ranking_storage_imutavel_update ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated USING(bucket_id<>'sgg-ranking-documentos') WITH CHECK(bucket_id<>'sgg-ranking-documentos');
CREATE POLICY ranking_storage_imutavel_delete ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated USING(bucket_id<>'sgg-ranking-documentos');
-- Upload que falha no vínculo pode deixar objeto órfão privado: não é exposto e requer limpeza administrativa.
