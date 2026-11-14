DROP FUNCTION IF EXISTS public.veiculo_qr(text);
CREATE FUNCTION public.veiculo_qr(_placa text)
 RETURNS TABLE(id uuid, placa text, modelo text, km_atual integer, filial text, tag_cliente text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT v.id, v.placa, v.modelo, v.km_atual, f.nome, v.tag_cliente
    FROM public.manut_veiculos v LEFT JOIN public.filiais f ON f.id = v.filial_id
   WHERE public.placa_norm(v.placa) = public.placa_norm(_placa) AND v.ativo
     AND public.veiculo_qr_ok(auth.uid(), v.filial_id)
   LIMIT 1
$function$;
REVOKE ALL ON FUNCTION public.veiculo_qr(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.veiculo_qr(text) TO authenticated, service_role;