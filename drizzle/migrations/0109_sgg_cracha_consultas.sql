CREATE TABLE public.sgg_cracha_consultas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  colaborador_id uuid NOT NULL REFERENCES public.sgg_colaboradores(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  consultado_em timestamptz NOT NULL DEFAULT now(),
  user_agent text
);
CREATE INDEX sgg_cracha_consultas_colab_idx ON public.sgg_cracha_consultas (colaborador_id, consultado_em DESC);
GRANT SELECT, INSERT ON public.sgg_cracha_consultas TO authenticated;
GRANT ALL ON public.sgg_cracha_consultas TO service_role;
ALTER TABLE public.sgg_cracha_consultas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "equipe registra propria consulta" ON public.sgg_cracha_consultas FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT public.sgg_pode((SELECT auth.uid()))));
CREATE POLICY "equipe le consultas" ON public.sgg_cracha_consultas FOR SELECT TO authenticated
  USING ((SELECT public.sgg_pode((SELECT auth.uid()))));