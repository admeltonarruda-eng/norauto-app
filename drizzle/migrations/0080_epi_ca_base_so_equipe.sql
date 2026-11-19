DROP POLICY IF EXISTS "epi_ca_base_ler" ON public.epi_ca_base;
CREATE POLICY "epi_ca_base_ler" ON public.epi_ca_base FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.get_user_roles(auth.uid()) r WHERE r <> 'fornecedor'::public.app_role));