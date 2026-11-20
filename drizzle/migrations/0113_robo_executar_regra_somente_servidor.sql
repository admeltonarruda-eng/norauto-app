REVOKE EXECUTE ON FUNCTION public.robo_executar_regra(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.robo_executar_regra(uuid) TO service_role;