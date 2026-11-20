CREATE OR REPLACE FUNCTION public.get_contract_rules(_contract uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(p.rules, '{}'::jsonb) || COALESCE(c.rules_override, '{}'::jsonb)
    FROM public.contracts c
    LEFT JOIN public.measurement_rule_profiles p ON p.id = c.rule_profile_id
   WHERE c.id = _contract
     AND (
       auth.uid() IS NULL
       OR (
         (c.gestor_id = auth.uid() OR c.fiscal_id = auth.uid() OR c.analista_id = auth.uid() OR c.fornecedor_id = auth.uid()
          OR ((public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'gestor') OR public.has_role(auth.uid(), 'gerente_geral'))
              AND public.contrato_filial_ok(auth.uid(), c.filial_id, c.id)))
         AND public.tem_permissao(auth.uid(), 'contratos', 'ver')
       )
     );
$function$;

CREATE OR REPLACE FUNCTION public.get_user_roles(_user_id uuid)
 RETURNS SETOF app_role
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT role FROM public.user_roles
   WHERE user_id = _user_id
     AND (auth.uid() IS NULL OR _user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
$function$;

CREATE OR REPLACE FUNCTION public.filiais_permitidas(_u uuid)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT f.id FROM public.filiais f
   WHERE f.ativo
     AND (auth.uid() IS NULL OR _u = auth.uid() OR public.is_master(auth.uid()))
     AND (public.is_master(_u)
       OR f.id IN (SELECT filial_id FROM public.filial_acessos WHERE user_id = _u))
$function$;