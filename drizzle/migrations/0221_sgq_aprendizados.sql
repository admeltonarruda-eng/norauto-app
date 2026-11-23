CREATE TABLE public.sgq_aprendizados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chave text NOT NULL CHECK (length(chave) BETWEEN 3 AND 300),
  documento_id uuid NOT NULL REFERENCES public.sgq_documentos(id),
  arquivo_nome text NOT NULL,
  sha256 text,
  criado_por uuid NOT NULL DEFAULT auth.uid(),
  criado_em timestamptz NOT NULL DEFAULT now(),
  desfeito_em timestamptz, desfeito_por uuid
);
CREATE INDEX sgq_aprendizados_chave ON public.sgq_aprendizados(chave) WHERE desfeito_em IS NULL;
GRANT SELECT, INSERT, UPDATE ON public.sgq_aprendizados TO authenticated;
GRANT ALL ON public.sgq_aprendizados TO service_role;
ALTER TABLE public.sgq_aprendizados ENABLE ROW LEVEL SECURITY;
CREATE POLICY sgq_apr_ler ON public.sgq_aprendizados FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.sgq_documentos d WHERE d.id=documento_id));
CREATE POLICY sgq_apr_gravar ON public.sgq_aprendizados FOR INSERT TO authenticated WITH CHECK (criado_por=(SELECT auth.uid()) AND desfeito_em IS NULL AND public.sgq_acesso('editar'));
CREATE POLICY sgq_apr_desfazer ON public.sgq_aprendizados FOR UPDATE TO authenticated USING (public.sgq_acesso('editar')) WITH CHECK (desfeito_por=(SELECT auth.uid()));
CREATE FUNCTION public.sgq_apr_guarda() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Aprendizado não pode ser apagado; desfaça.'; END IF;
  IF OLD.desfeito_em IS NOT NULL OR NEW.chave<>OLD.chave OR NEW.documento_id<>OLD.documento_id OR NEW.criado_por<>OLD.criado_por OR NEW.criado_em<>OLD.criado_em OR NEW.arquivo_nome<>OLD.arquivo_nome THEN
    RAISE EXCEPTION 'Só é possível desfazer o aprendizado.'; END IF;
  NEW.desfeito_em := now();
  RETURN NEW;
END $$;
CREATE TRIGGER tg_sgq_apr_guarda BEFORE UPDATE OR DELETE ON public.sgq_aprendizados FOR EACH ROW EXECUTE FUNCTION public.sgq_apr_guarda();
REVOKE ALL ON FUNCTION public.sgq_apr_guarda() FROM PUBLIC, anon, authenticated;