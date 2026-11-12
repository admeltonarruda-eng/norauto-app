DROP POLICY IF EXISTS manut_os_anexos_ler ON storage.objects;

-- Leitura de orçamentos e fotos da O.S.: o arquivo precisa estar registrado num orçamento/foto
-- (ou ser do próprio usuário que acabou de enviar) e a O.S. precisa ser de um veículo de uma filial
-- que o usuário enxerga, com acesso ao módulo.
CREATE POLICY manut_os_anexos_ler ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'manut-os-anexos'
  AND (SELECT public.sgg_pode((SELECT auth.uid())))
  AND EXISTS (
    SELECT 1
    FROM public.manut_os o
    JOIN public.manut_veiculos v ON v.id = o.veiculo_id
    WHERE o.id::text = (storage.foldername(storage.objects.name))[1]
      AND (
        (SELECT public.ve_tudo((SELECT auth.uid())))
        OR (v.filial_id IS NOT NULL AND v.filial_id IN (SELECT public.filiais_efetivas((SELECT auth.uid()))))
      )
  )
  AND (
    storage.objects.owner_id = (SELECT auth.uid()::text)
    OR EXISTS (SELECT 1 FROM public.manut_os_orcamentos r WHERE r.arquivo_path = storage.objects.name AND r.os_id::text = (storage.foldername(storage.objects.name))[1])
    OR EXISTS (SELECT 1 FROM public.manut_os_fotos f WHERE f.arquivo_path = storage.objects.name AND f.os_id::text = (storage.foldername(storage.objects.name))[1])
  )
);