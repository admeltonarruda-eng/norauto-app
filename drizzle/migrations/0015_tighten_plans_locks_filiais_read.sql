DROP POLICY IF EXISTS plans_read ON public.plans;
CREATE POLICY plans_read ON public.plans FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS al_select ON public.automation_locks;
CREATE POLICY al_select ON public.automation_locks FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role)
      OR public.has_role(auth.uid(), 'gestor'::app_role)
      OR public.has_role(auth.uid(), 'gerente_geral'::app_role));

DROP POLICY IF EXISTS filiais_select ON public.filiais;
CREATE POLICY filiais_select ON public.filiais FOR SELECT TO authenticated
  USING (public.is_master(auth.uid())
      OR id IN (SELECT fa.filial_id FROM public.filial_acessos fa WHERE fa.user_id = auth.uid()));