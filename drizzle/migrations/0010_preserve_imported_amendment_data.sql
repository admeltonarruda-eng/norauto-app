ALTER TABLE public.contracts ADD COLUMN IF NOT EXISTS termino_aditivo_importado date;
ALTER TABLE public.contracts ADD COLUMN IF NOT EXISTS termos_aditivos_importados integer;
COMMENT ON COLUMN public.contracts.termino_aditivo_importado IS 'Término de aditivo vindo da planilha de controle (antes do registro de aditivos no sistema).';
COMMENT ON COLUMN public.contracts.termos_aditivos_importados IS 'Quantidade de aditivos vinda da planilha de controle.';
UPDATE public.contracts SET termino_aditivo_importado = termino_aditivo_vigente, termos_aditivos_importados = termos_aditivos
  WHERE NOT EXISTS (SELECT 1 FROM public.contract_amendments a WHERE a.contract_id = contracts.id);

CREATE OR REPLACE FUNCTION public.tg_sync_contract_amendments()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid := coalesce(NEW.contract_id, OLD.contract_id);
BEGIN
  UPDATE contracts c SET
    termino_aditivo_vigente = nullif(greatest(
      coalesce(c.termino_aditivo_importado, '1900-01-01'::date),
      coalesce((SELECT max(novo_vencimento) FROM contract_amendments a WHERE a.contract_id = cid), '1900-01-01'::date)
    ), '1900-01-01'::date),
    termos_aditivos = nullif(coalesce(c.termos_aditivos_importados, 0) + (SELECT count(*) FROM contract_amendments a WHERE a.contract_id = cid), 0),
    updated_at = now()
  WHERE c.id = cid;
  RETURN NULL;
END $$;