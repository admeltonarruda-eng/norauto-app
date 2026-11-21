CREATE TABLE public.medicao_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  measurement_id uuid NOT NULL REFERENCES public.measurements(id) ON DELETE CASCADE,
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  front_id uuid REFERENCES public.billing_fronts(id) ON DELETE SET NULL,
  tipo text NOT NULL CHECK (tipo IN ('bm','release','fatura','nf','declaracao','outro')),
  numero text,
  data_documento date,
  valor numeric(14,2),
  arquivo_nome text NOT NULL,
  storage_path text NOT NULL,
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  observacao text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (measurement_id, sha256)
);
CREATE INDEX medicao_documentos_med ON public.medicao_documentos(measurement_id);
GRANT SELECT, INSERT, DELETE ON public.medicao_documentos TO authenticated;
GRANT ALL ON public.medicao_documentos TO service_role;
ALTER TABLE public.medicao_documentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY med_docs_ver ON public.medicao_documentos FOR SELECT TO authenticated USING (contract_id IN (SELECT public.my_contract_ids()));
CREATE POLICY med_docs_criar ON public.medicao_documentos FOR INSERT TO authenticated WITH CHECK (
  public.user_can_access_contract(auth.uid(), contract_id)
  AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor') OR public.has_role(auth.uid(),'fiscal') OR public.has_role(auth.uid(),'analista'))
  AND EXISTS (SELECT 1 FROM public.measurements m WHERE m.id = measurement_id AND m.contract_id = medicao_documentos.contract_id));
CREATE POLICY med_docs_excluir ON public.medicao_documentos FOR DELETE TO authenticated USING (
  public.user_can_access_contract(auth.uid(), contract_id) AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor')));

CREATE POLICY med_dossie_ler ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'medicao-dossie' AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  AND ((storage.foldername(name))[1])::uuid IN (SELECT public.my_contract_ids()));
CREATE POLICY med_dossie_enviar ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'medicao-dossie' AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  AND public.user_can_access_contract(auth.uid(), ((storage.foldername(name))[1])::uuid)
  AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor') OR public.has_role(auth.uid(),'fiscal') OR public.has_role(auth.uid(),'analista')));
CREATE POLICY med_dossie_excluir ON storage.objects FOR DELETE TO authenticated USING (
  bucket_id = 'medicao-dossie' AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  AND public.user_can_access_contract(auth.uid(), ((storage.foldername(name))[1])::uuid)
  AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor')));