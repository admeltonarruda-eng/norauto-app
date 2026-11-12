DROP POLICY IF EXISTS combustivel_nfe_arquivos_ler ON storage.objects;
DROP POLICY IF EXISTS combustivel_nfe_arquivos_excluir ON storage.objects;
CREATE POLICY combustivel_nfe_arquivos_ler ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'combustivel-nfe' AND EXISTS (SELECT 1 FROM public.combustivel_nfe n WHERE n.arquivo_path = storage.objects.name));
CREATE POLICY combustivel_nfe_arquivos_excluir ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'combustivel-nfe' AND EXISTS (SELECT 1 FROM public.combustivel_nfe n WHERE n.arquivo_path = storage.objects.name));