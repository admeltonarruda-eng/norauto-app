CREATE OR REPLACE FUNCTION public.telemetria_pode_ver(_u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = _u AND ur.role::text = ANY (ARRAY['admin','gestor','fiscal','analista','gerente_geral']))
$$;
REVOKE EXECUTE ON FUNCTION public.telemetria_pode_ver(uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.telemetria_pode_ver(uuid) TO authenticated;
DROP POLICY "Ver consequencias" ON public.telemetria_consequencias;
CREATE POLICY "Ver consequencias" ON public.telemetria_consequencias FOR SELECT TO authenticated USING (public.telemetria_pode_ver(auth.uid()));
DROP POLICY "Ver config" ON public.telemetria_config;
CREATE POLICY "Ver config" ON public.telemetria_config FOR SELECT TO authenticated USING (public.telemetria_pode_ver(auth.uid()));
DROP POLICY "Ver alertas" ON public.telemetria_alertas;
CREATE POLICY "Ver alertas" ON public.telemetria_alertas FOR SELECT TO authenticated USING (public.telemetria_pode_ver(auth.uid()));