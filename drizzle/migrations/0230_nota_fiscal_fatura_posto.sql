ALTER TABLE public.frota_faturas_posto
  ADD COLUMN IF NOT EXISTS nf_arquivo text,
  ADD COLUMN IF NOT EXISTS nf_numero_doc text,
  ADD COLUMN IF NOT EXISTS nf_cnpj text,
  ADD COLUMN IF NOT EXISTS nf_valor numeric,
  ADD COLUMN IF NOT EXISTS nf_situacao text,
  ADD COLUMN IF NOT EXISTS nf_motivos text[],
  ADD COLUMN IF NOT EXISTS nf_registrada_em timestamptz,
  ADD COLUMN IF NOT EXISTS nf_registrada_por uuid;

CREATE OR REPLACE FUNCTION public.registrar_nf_fatura_posto(_fatura uuid, _numero text, _cnpj text, _valor numeric, _arquivo text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.frota_faturas_posto; m text[] := '{}'; total numeric; sit text;
BEGIN
  SELECT * INTO f FROM public.frota_faturas_posto WHERE id = _fatura;
  IF f.id IS NULL OR NOT (sgg_pode(auth.uid()) AND (ve_tudo(auth.uid()) OR (f.filial_id IS NOT NULL AND f.filial_id IN (SELECT filiais_efetivas(auth.uid()))))) THEN
    RAISE EXCEPTION 'Fatura não encontrada ou sem acesso.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.frota_fatura_aprovacoes a WHERE a.fatura_id = _fatura) THEN
    RAISE EXCEPTION 'Esta fatura já tem aprovação assinada; a nota fiscal não pode ser trocada.';
  END IF;
  IF _arquivo IS NULL OR split_part(_arquivo, '/', 1) <> _fatura::text THEN RAISE EXCEPTION 'Anexe o arquivo da nota fiscal.'; END IF;
  total := coalesce(f.total_valor, f.soma_linhas);
  IF coalesce(btrim(_numero), '') = '' THEN m := m || 'Número da nota não informado.'; END IF;
  IF regexp_replace(coalesce(_cnpj,''), '\D', '', 'g') = '' THEN m := m || 'CNPJ do emitente não informado.';
  ELSIF f.emitente_cnpj IS NOT NULL AND regexp_replace(_cnpj, '\D', '', 'g') <> regexp_replace(f.emitente_cnpj, '\D', '', 'g') THEN
    m := m || 'CNPJ da nota diferente do CNPJ do posto na fatura.'; END IF;
  IF _valor IS NULL THEN m := m || 'Valor da nota não informado.';
  ELSIF total IS NULL THEN m := m || 'A fatura não tem total para comparar.';
  ELSIF abs(_valor - total) > 0.01 THEN m := m || ('Valor da nota diferente do total da fatura (diferença de R$ ' || to_char(abs(_valor - total), 'FM999G999G990D00') || ').'); END IF;
  sit := CASE WHEN array_length(m, 1) IS NULL THEN 'confere' ELSE 'divergente' END;
  UPDATE public.frota_faturas_posto SET nf_arquivo = _arquivo, nf_numero_doc = nullif(btrim(_numero), ''), nf_cnpj = nullif(regexp_replace(coalesce(_cnpj,''), '\D', '', 'g'), ''),
    nf_valor = _valor, nf_situacao = sit, nf_motivos = m, nf_registrada_em = now(), nf_registrada_por = auth.uid(),
    nota_fiscal = coalesce(nullif(btrim(_numero), ''), nota_fiscal)
  WHERE id = _fatura;
  RETURN sit;
END $$;
REVOKE ALL ON FUNCTION public.registrar_nf_fatura_posto(uuid, text, text, numeric, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.registrar_nf_fatura_posto(uuid, text, text, numeric, text) TO authenticated;

CREATE POLICY frota_notas_posto_enviar ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'frota-notas-posto' AND EXISTS (SELECT 1 FROM public.frota_faturas_posto f WHERE f.id::text = (storage.foldername(name))[1]));
CREATE POLICY frota_notas_posto_ver ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'frota-notas-posto' AND EXISTS (SELECT 1 FROM public.frota_faturas_posto f WHERE f.id::text = (storage.foldername(name))[1]));