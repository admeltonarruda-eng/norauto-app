DROP POLICY IF EXISTS "epi_ca_base_ler" ON public.epi_ca_base;
REVOKE ALL ON public.epi_ca_base FROM anon;
CREATE POLICY "epi_ca_base_ler" ON public.epi_ca_base FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);