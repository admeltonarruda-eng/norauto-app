DROP POLICY IF EXISTS combustivel_nfe_arquivos_ler ON storage.objects;
DROP POLICY IF EXISTS combustivel_nfe_arquivos_excluir ON storage.objects;

-- Leitura: só quando o usuário logado pode ver a NF dona do arquivo (mesma regra de filial da tabela).
CREATE POLICY combustivel_nfe_arquivos_ler ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'combustivel-nfe'
    AND (SELECT public.sgg_pode((SELECT auth.uid())))
    AND EXISTS (
      SELECT 1 FROM public.combustivel_nfe n
      WHERE n.arquivo_path = storage.objects.name
        AND ((SELECT public.ve_tudo((SELECT auth.uid())))
             OR (n.filial_id IS NOT NULL AND n.filial_id IN (SELECT public.filiais_efetivas((SELECT auth.uid())))))
    )
  );

-- Exclusão: só quem enviou o arquivo, e ainda com acesso à filial da NF (ou arquivo órfão do próprio usuário).
CREATE POLICY combustivel_nfe_arquivos_excluir ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'combustivel-nfe'
    AND owner_id = (SELECT auth.uid()::text)
    AND (SELECT public.sgg_pode((SELECT auth.uid())))
    AND (
      NOT EXISTS (SELECT 1 FROM public.combustivel_nfe n WHERE n.arquivo_path = storage.objects.name)
      OR EXISTS (
        SELECT 1 FROM public.combustivel_nfe n
        WHERE n.arquivo_path = storage.objects.name
          AND ((SELECT public.ve_tudo((SELECT auth.uid())))
               OR (n.filial_id IS NOT NULL AND n.filial_id IN (SELECT public.filiais_efetivas((SELECT auth.uid())))))
      )
    )
  );