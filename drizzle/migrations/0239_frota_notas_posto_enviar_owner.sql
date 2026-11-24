DROP POLICY IF EXISTS frota_notas_posto_enviar ON storage.objects;
CREATE POLICY frota_notas_posto_enviar ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'frota-notas-posto'
  AND owner_id = (SELECT auth.uid()::text)
  AND EXISTS (SELECT 1 FROM public.frota_faturas_posto f WHERE f.id::text = (storage.foldername(objects.name))[1])
);