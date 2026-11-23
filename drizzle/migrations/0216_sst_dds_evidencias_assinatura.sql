CREATE TABLE public.sst_dds_evidencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dds_id uuid NOT NULL REFERENCES public.sst_dds(id) ON DELETE CASCADE,
  arquivo_path text NOT NULL UNIQUE,
  nome text NOT NULL DEFAULT '',
  tipo text NOT NULL DEFAULT '',
  legenda text NOT NULL DEFAULT '',
  enviado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.sst_dds_evidencias TO authenticated;
GRANT ALL ON public.sst_dds_evidencias TO service_role;
ALTER TABLE public.sst_dds_evidencias ENABLE ROW LEVEL SECURITY;
CREATE POLICY sst_dds_ev_ler ON public.sst_dds_evidencias FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.sst_dds d WHERE d.id = dds_id));
CREATE POLICY sst_dds_ev_criar ON public.sst_dds_evidencias FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM public.sst_dds d WHERE d.id = dds_id) AND split_part(arquivo_path,'/',1) = dds_id::text);
CREATE POLICY sst_dds_ev_excluir ON public.sst_dds_evidencias FOR DELETE TO authenticated USING (enviado_por = auth.uid() AND EXISTS (SELECT 1 FROM public.sst_dds d WHERE d.id = dds_id AND NOT d.encerrado));
CREATE INDEX sst_dds_evidencias_dds ON public.sst_dds_evidencias(dds_id);

CREATE POLICY sst_dds_arq_ler ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'sst-dds' AND EXISTS (SELECT 1 FROM public.sst_dds d WHERE d.id::text = split_part(name,'/',1)));
CREATE POLICY sst_dds_arq_criar ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'sst-dds' AND EXISTS (SELECT 1 FROM public.sst_dds d WHERE d.id::text = split_part(name,'/',1)));
CREATE POLICY sst_dds_arq_excluir ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'sst-dds' AND owner_id = auth.uid()::text AND EXISTS (SELECT 1 FROM public.sst_dds d WHERE d.id::text = split_part(name,'/',1) AND NOT d.encerrado));

ALTER TABLE public.sst_dds_presencas ADD COLUMN assinatura_png text, ADD COLUMN assinatura_sha256 text, ADD COLUMN assinatura_ip text;