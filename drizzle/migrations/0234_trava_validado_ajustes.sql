CREATE OR REPLACE FUNCTION public.frota_ajuste_trava_validado()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.abastecimento_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.frota_abastecimentos WHERE id = NEW.abastecimento_id AND validado_fornecedor_em IS NOT NULL) THEN
    IF auth.uid() IS NULL THEN RETURN NULL; END IF;
    RAISE EXCEPTION 'Lançamento validado pela fatura do fornecedor: não pode mais ser alterado nem excluído.';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.frota_ajuste_trava_validado() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS z_trava_validado_fornecedor ON public.frota_abastecimento_ajustes;
CREATE TRIGGER z_trava_validado_fornecedor BEFORE INSERT ON public.frota_abastecimento_ajustes
  FOR EACH ROW EXECUTE FUNCTION public.frota_ajuste_trava_validado();