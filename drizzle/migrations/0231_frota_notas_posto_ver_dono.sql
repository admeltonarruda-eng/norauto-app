DROP POLICY IF EXISTS frota_notas_posto_ver ON storage.objects;
CREATE POLICY frota_notas_posto_ver ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'frota-notas-posto'
  AND EXISTS (SELECT 1 FROM public.frota_faturas_posto f WHERE f.id::text = (storage.foldername(objects.name))[1])
  AND (owner_id = (select auth.uid()::text) OR public.frota_pode_editar((select auth.uid())))
);