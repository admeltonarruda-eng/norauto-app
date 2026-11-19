CREATE OR REPLACE FUNCTION public.epi_colab_ok(_colab uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.sgg_pode(auth.uid()) AND EXISTS (
    SELECT 1 FROM public.sgg_colaboradores c WHERE c.id = _colab
      AND (public.ve_tudo(auth.uid()) OR c.filial_id IN (SELECT public.filiais_permitidas(auth.uid()))))
$$;
REVOKE EXECUTE ON FUNCTION public.epi_colab_ok(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.epi_colab_ok(uuid) TO authenticated;

DROP POLICY IF EXISTS epi_fichas_importadas_criar ON public.epi_fichas_importadas;
DROP POLICY IF EXISTS epi_fichas_importadas_atualizar ON public.epi_fichas_importadas;
DROP POLICY IF EXISTS epi_fichas_importadas_ler ON public.epi_fichas_importadas;
CREATE POLICY epi_fichas_importadas_criar ON public.epi_fichas_importadas FOR INSERT TO authenticated WITH CHECK (public.epi_colab_ok(colaborador_id));
CREATE POLICY epi_fichas_importadas_atualizar ON public.epi_fichas_importadas FOR UPDATE TO authenticated USING (public.epi_colab_ok(colaborador_id)) WITH CHECK (public.epi_colab_ok(colaborador_id));
CREATE POLICY epi_fichas_importadas_ler ON public.epi_fichas_importadas FOR SELECT TO authenticated USING (public.epi_colab_ok(colaborador_id));

DROP POLICY IF EXISTS epi_entregas_colab ON public.epi_entregas;
CREATE POLICY epi_entregas_colab ON public.epi_entregas FOR ALL TO authenticated USING (public.epi_colab_ok(colaborador_id)) WITH CHECK (public.epi_colab_ok(colaborador_id));