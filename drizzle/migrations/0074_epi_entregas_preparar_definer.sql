ALTER FUNCTION public.tg_epi_entregas_preparar() SECURITY DEFINER;
REVOKE EXECUTE ON FUNCTION public.tg_epi_entregas_preparar() FROM PUBLIC, anon, authenticated;