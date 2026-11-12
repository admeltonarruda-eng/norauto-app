-- Matriz (admin, gerente geral ou usuário com acesso à filial matriz) vê todas as filiais.
CREATE OR REPLACE FUNCTION public.is_master(_u uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.has_role(_u, 'admin') OR public.has_role(_u, 'gerente_geral') OR EXISTS (
    SELECT 1 FROM public.filial_acessos fa JOIN public.filiais f ON f.id = fa.filial_id
     WHERE fa.user_id = _u AND f.is_matriz AND f.ativo)
$function$;