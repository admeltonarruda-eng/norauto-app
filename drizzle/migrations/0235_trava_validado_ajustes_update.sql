CREATE OR REPLACE FUNCTION public.frota_ajuste_trava_validado_upd()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF OLD.abastecimento_id IS NOT NULL AND NEW.status IS DISTINCT FROM OLD.status
     AND EXISTS (SELECT 1 FROM public.frota_abastecimentos WHERE id = OLD.abastecimento_id AND validado_fornecedor_em IS NOT NULL) THEN
    IF auth.uid() IS NULL THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'Lançamento validado pela fatura do fornecedor: não pode mais ser alterado nem excluído.';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.frota_ajuste_trava_validado_upd() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS z_trava_validado_fornecedor_upd ON public.frota_abastecimento_ajustes;
CREATE TRIGGER z_trava_validado_fornecedor_upd BEFORE UPDATE ON public.frota_abastecimento_ajustes
  FOR EACH ROW EXECUTE FUNCTION public.frota_ajuste_trava_validado_upd();