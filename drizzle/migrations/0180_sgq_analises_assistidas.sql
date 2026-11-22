CREATE TABLE public.sgq_analises (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),documento_id uuid NOT NULL REFERENCES public.sgq_documentos(id),versoes uuid[] NOT NULL,modelo text NOT NULL,resultado jsonb NOT NULL,solicitado_por uuid NOT NULL,criado_em timestamptz NOT NULL DEFAULT now());
GRANT SELECT,INSERT ON public.sgq_analises TO authenticated; GRANT ALL ON public.sgq_analises TO service_role;
ALTER TABLE public.sgq_analises ENABLE ROW LEVEL SECURITY;
CREATE POLICY sgq_analise_ver ON public.sgq_analises FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.sgq_documentos d WHERE d.id=documento_id AND public.sgq_acesso('ver',d.filial_id)));
CREATE POLICY sgq_analise_gravar ON public.sgq_analises FOR INSERT TO authenticated WITH CHECK(solicitado_por=auth.uid() AND EXISTS(SELECT 1 FROM public.sgq_documentos d WHERE d.id=documento_id AND public.sgq_acesso('editar',d.filial_id)));
CREATE TRIGGER sgq_analises_imutavel BEFORE UPDATE OR DELETE ON public.sgq_analises FOR EACH ROW EXECUTE FUNCTION public.sgq_imutavel();
CREATE TRIGGER sgq_analises_nao_esvaziar BEFORE TRUNCATE ON public.sgq_analises FOR EACH STATEMENT EXECUTE FUNCTION public.sgq_imutavel();
CREATE INDEX sgq_analises_doc ON public.sgq_analises(documento_id,criado_em DESC);