CREATE TABLE public.contrato_documento_acessos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  documento_id uuid NOT NULL REFERENCES public.contrato_documentos(id) ON DELETE RESTRICT,
  contract_id uuid NOT NULL,
  acao text NOT NULL CHECK (acao IN ('visualizou','baixou')),
  usuario_id uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contrato_documento_acessos_doc_idx ON public.contrato_documento_acessos(documento_id, created_at DESC);
GRANT SELECT, INSERT ON public.contrato_documento_acessos TO authenticated;
GRANT ALL ON public.contrato_documento_acessos TO service_role;
ALTER TABLE public.contrato_documento_acessos ENABLE ROW LEVEL SECURITY;
CREATE POLICY cda_select ON public.contrato_documento_acessos FOR SELECT TO authenticated USING (public.user_can_access_contract(auth.uid(), contract_id));
CREATE POLICY cda_insert ON public.contrato_documento_acessos FOR INSERT TO authenticated WITH CHECK (
  usuario_id = auth.uid() AND public.user_can_access_contract(auth.uid(), contract_id)
  AND EXISTS (SELECT 1 FROM public.contrato_documentos d WHERE d.id = documento_id AND d.contract_id = contrato_documento_acessos.contract_id));