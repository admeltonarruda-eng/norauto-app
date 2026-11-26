CREATE OR REPLACE FUNCTION public.filial_filtro(_u uuid)
 RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT p.filial_ativa FROM public.profiles p
   WHERE (_u = auth.uid() OR auth.uid() IS NULL)
     AND p.id = _u AND p.filial_ativa IN (SELECT public.filiais_permitidas(_u))
$function$;

CREATE OR REPLACE FUNCTION public.filiais_efetivas(_u uuid)
 RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT y FROM (
    SELECT x AS y FROM (SELECT public.filial_filtro(_u) AS x) t WHERE x IS NOT NULL
    UNION ALL
    SELECT id FROM public.filiais_permitidas(_u) AS id WHERE public.filial_filtro(_u) IS NULL
  ) s WHERE (_u = auth.uid() OR auth.uid() IS NULL)
$function$;

CREATE OR REPLACE FUNCTION public.filial_padrao(_u uuid)
 RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN (_u = auth.uid() OR auth.uid() IS NULL) THEN coalesce(
    public.filial_filtro(_u),
    (SELECT fa.filial_id FROM public.filial_acessos fa JOIN public.filiais f ON f.id = fa.filial_id
      WHERE fa.user_id = _u AND f.ativo ORDER BY f.is_matriz DESC, f.nome LIMIT 1),
    (SELECT id FROM public.filiais WHERE is_matriz AND ativo LIMIT 1)) END
$function$;

CREATE OR REPLACE FUNCTION public.filial_visivel(_u uuid, _filial uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT (_u = auth.uid() OR auth.uid() IS NULL)
     AND (public.ve_tudo(_u) OR (_filial IS NOT NULL AND _filial IN (SELECT public.filiais_efetivas(_u))))
$function$;

CREATE OR REPLACE FUNCTION public.frota_pode_editar(_user_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT (_user_id = auth.uid() OR auth.uid() IS NULL) AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id
    AND role IN ('admin','gestor','gerente_geral'))
$function$;