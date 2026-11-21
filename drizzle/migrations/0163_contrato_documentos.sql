CREATE TABLE public.contrato_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE RESTRICT,
  tipo text NOT NULL CHECK (tipo IN ('minuta','contrato','aditivo','qqp','outro')),
  aditivo_numero integer,
  versao integer NOT NULL DEFAULT 1,
  titulo text NOT NULL,
  data_documento date,
  observacao text,
  arquivo_path text NOT NULL,
  arquivo_nome text NOT NULL,
  arquivo_sha256 text,
  enviado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contrato_documentos_contract_idx ON public.contrato_documentos(contract_id, tipo, created_at);
GRANT SELECT, INSERT ON public.contrato_documentos TO authenticated;
GRANT ALL ON public.contrato_documentos TO service_role;
ALTER TABLE public.contrato_documentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY cdoc_select ON public.contrato_documentos FOR SELECT TO authenticated USING (public.user_can_access_contract(auth.uid(), contract_id));
CREATE POLICY cdoc_insert ON public.contrato_documentos FOR INSERT TO authenticated WITH CHECK (
  (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor') OR public.has_role(auth.uid(),'gerente_geral'))
  AND public.user_can_access_contract(auth.uid(), contract_id) AND public.tem_permissao(auth.uid(),'contratos','editar')
  AND enviado_por = auth.uid());
CREATE POLICY cdoc_obj_select ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'contrato-documentos' AND public.user_can_access_contract(auth.uid(), ((storage.foldername(name))[1])::uuid));
CREATE POLICY cdoc_obj_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'contrato-documentos'
  AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor') OR public.has_role(auth.uid(),'gerente_geral'))
  AND public.user_can_access_contract(auth.uid(), ((storage.foldername(name))[1])::uuid)
  AND public.tem_permissao(auth.uid(),'contratos','editar'));