DROP POLICY "bluefleet_leitura_gestao" ON public.bluefleet_registros;
CREATE POLICY "bluefleet_leitura_gestao" ON public.bluefleet_registros FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'gerente_geral')));