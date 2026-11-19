DROP POLICY IF EXISTS "km_param_ler" ON public.frota_km_parametros;
CREATE POLICY "km_param_ler" ON public.frota_km_parametros FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral') OR public.sgg_pode(auth.uid()));