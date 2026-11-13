DROP POLICY IF EXISTS manut_os_anexos_enviar ON storage.objects;
CREATE POLICY manut_os_anexos_enviar ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'manut-os-anexos'
    AND owner_id = (SELECT auth.uid()::text)
    AND (SELECT public.sgg_pode((SELECT auth.uid())))
    AND EXISTS (
      SELECT 1
      FROM public.manut_os o
      JOIN public.manut_veiculos v ON v.id = o.veiculo_id
      WHERE o.id::text = (storage.foldername(objects.name))[1]
        AND o.status <> ALL (ARRAY['concluida'::text, 'cancelada'::text])
        AND (
          (SELECT public.ve_tudo((SELECT auth.uid())))
          OR (v.filial_id IS NOT NULL AND v.filial_id IN (SELECT public.filiais_permitidas((SELECT auth.uid()))))
        )
    )
  );