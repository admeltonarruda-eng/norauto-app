CREATE OR REPLACE FUNCTION public.manut_robos_limpar_teste(_prefixo text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Somente administrador pode limpar robôs de teste' USING ERRCODE = '42501';
  END IF;
  IF _prefixo IS NULL OR _prefixo !~ '^TESTE-AUTO-[A-Z0-9]{4,}' THEN
    RAISE EXCEPTION 'Prefixo de teste inválido';
  END IF;
  DELETE FROM public.manut_robos
   WHERE codigo LIKE 'TESTE-AUTO-%'
     AND left(codigo, length(_prefixo)) = _prefixo
     AND created_at > now() - interval '1 hour';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $function$;
REVOKE ALL ON FUNCTION public.manut_robos_limpar_teste(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manut_robos_limpar_teste(text) TO authenticated, service_role;