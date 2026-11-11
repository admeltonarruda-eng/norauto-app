-- Placa sempre no padrão único: só letras e números, maiúsculas, sem "-" ou espaços.
CREATE OR REPLACE FUNCTION public.tg_placa_padrao()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.placa IS NOT NULL THEN
    NEW.placa := nullif(public.placa_norm(NEW.placa), '');
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.tg_placa_padrao() FROM PUBLIC, anon, authenticated;

UPDATE public.frota_abastecimentos SET placa = public.placa_norm(placa) WHERE placa IS NOT NULL AND placa <> public.placa_norm(placa) AND public.placa_norm(placa) <> '';
UPDATE public.billing_fronts SET placa = public.placa_norm(placa) WHERE placa IS NOT NULL AND placa <> public.placa_norm(placa) AND public.placa_norm(placa) <> '';

CREATE TRIGGER a_placa_padrao BEFORE INSERT OR UPDATE OF placa ON public.manut_veiculos FOR EACH ROW EXECUTE FUNCTION public.tg_placa_padrao();
CREATE TRIGGER a_placa_padrao BEFORE INSERT OR UPDATE OF placa ON public.frota_abastecimentos FOR EACH ROW EXECUTE FUNCTION public.tg_placa_padrao();
CREATE TRIGGER a_placa_padrao BEFORE INSERT OR UPDATE OF placa ON public.frota_fatura_posto_itens FOR EACH ROW EXECUTE FUNCTION public.tg_placa_padrao();
CREATE TRIGGER a_placa_padrao BEFORE INSERT OR UPDATE OF placa ON public.manut_solicitacoes FOR EACH ROW EXECUTE FUNCTION public.tg_placa_padrao();
CREATE TRIGGER a_placa_padrao BEFORE INSERT OR UPDATE OF placa ON public.sgg_veiculos FOR EACH ROW EXECUTE FUNCTION public.tg_placa_padrao();
CREATE TRIGGER a_placa_padrao BEFORE INSERT OR UPDATE OF placa ON public.escalas FOR EACH ROW EXECUTE FUNCTION public.tg_placa_padrao();
CREATE TRIGGER a_placa_padrao BEFORE INSERT OR UPDATE OF placa ON public.expense_records FOR EACH ROW EXECUTE FUNCTION public.tg_placa_padrao();
CREATE TRIGGER a_placa_padrao BEFORE INSERT OR UPDATE OF placa ON public.billing_fronts FOR EACH ROW EXECUTE FUNCTION public.tg_placa_padrao();