DROP POLICY IF EXISTS "perfil le" ON public.permissoes_perfil;
CREATE POLICY "perfil le" ON public.permissoes_perfil FOR SELECT TO authenticated
USING (
  public.has_role((SELECT auth.uid()), role)
  OR public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
);