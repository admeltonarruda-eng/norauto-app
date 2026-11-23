ALTER TABLE public.sgq_controles ADD COLUMN responsavel_id uuid, ADD COLUMN responsavel_nome text;
CREATE TABLE public.sgq_evidencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  documento_id uuid NOT NULL REFERENCES public.sgq_documentos(id),
  versao_id uuid REFERENCES public.sgq_versoes(id),
  tipo text NOT NULL CHECK (tipo IN ('analise_critica','divulgacao','auditoria','acao_corretiva','outro')),
  data date NOT NULL,
  descricao text NOT NULL CHECK (length(trim(descricao))>=5),
  arquivo_path text, arquivo_nome text,
  enviado_por uuid NOT NULL DEFAULT auth.uid(),
  enviado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sgq_evid_doc ON public.sgq_evidencias(documento_id, data DESC);
GRANT SELECT, INSERT ON public.sgq_evidencias TO authenticated;
GRANT ALL ON public.sgq_evidencias TO service_role;
ALTER TABLE public.sgq_evidencias ENABLE ROW LEVEL SECURITY;
CREATE POLICY sgq_evid_ler ON public.sgq_evidencias FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.sgq_documentos d WHERE d.id=documento_id));
CREATE POLICY sgq_evid_ins ON public.sgq_evidencias FOR INSERT TO authenticated WITH CHECK (enviado_por=(SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.sgq_documentos d WHERE d.id=documento_id AND public.sgq_acesso('editar',d.filial_id)) AND (arquivo_path IS NULL OR split_part(arquivo_path,'/',1)=documento_id::text));
CREATE FUNCTION public.sgq_evid_auditar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  INSERT INTO public.sgq_auditoria(documento_id,versao_id,evento,detalhes,usuario_id) VALUES (NEW.documento_id,NEW.versao_id,'evidencia_registrada',jsonb_build_object('tipo',NEW.tipo,'data',NEW.data,'arquivo',NEW.arquivo_nome),auth.uid());
  RETURN NEW;
END $$;
CREATE TRIGGER tg_sgq_evid_auditar AFTER INSERT ON public.sgq_evidencias FOR EACH ROW EXECUTE FUNCTION public.sgq_evid_auditar();
CREATE FUNCTION public.sgq_evid_imutavel() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Evidência não pode ser alterada nem apagada.'; END $$;
CREATE TRIGGER tg_sgq_evid_imutavel BEFORE UPDATE OR DELETE ON public.sgq_evidencias FOR EACH ROW EXECUTE FUNCTION public.sgq_evid_imutavel();
REVOKE ALL ON FUNCTION public.sgq_evid_auditar(), public.sgq_evid_imutavel() FROM PUBLIC, anon, authenticated;
CREATE POLICY sgq_evidencia_ver ON storage.objects FOR SELECT TO authenticated USING (bucket_id='sgq-documentos' AND EXISTS (SELECT 1 FROM public.sgq_evidencias e JOIN public.sgq_documentos d ON d.id=e.documento_id WHERE e.arquivo_path=objects.name AND public.sgq_acesso('ver',d.filial_id)));