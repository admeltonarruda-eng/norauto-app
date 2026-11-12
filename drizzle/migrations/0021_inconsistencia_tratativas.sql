CREATE TABLE public.inconsistencia_tratativas (
  chave text PRIMARY KEY,
  modulo text NOT NULL,
  tipo text NOT NULL,
  status text NOT NULL CHECK (status IN ('conferido','ignorar')),
  nota text,
  usuario uuid DEFAULT auth.uid(),
  criado_em timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inconsistencia_tratativas TO authenticated;
GRANT ALL ON public.inconsistencia_tratativas TO service_role;
ALTER TABLE public.inconsistencia_tratativas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "inconsistencia_tratativas_ver" ON public.inconsistencia_tratativas FOR SELECT TO authenticated USING ((SELECT public.sgg_pode(auth.uid())));
CREATE POLICY "inconsistencia_tratativas_incluir" ON public.inconsistencia_tratativas FOR INSERT TO authenticated WITH CHECK ((SELECT public.sgg_pode(auth.uid())) AND usuario = auth.uid());
CREATE POLICY "inconsistencia_tratativas_alterar" ON public.inconsistencia_tratativas FOR UPDATE TO authenticated USING ((SELECT public.sgg_pode(auth.uid()))) WITH CHECK ((SELECT public.sgg_pode(auth.uid())) AND usuario = auth.uid());
CREATE POLICY "inconsistencia_tratativas_reabrir" ON public.inconsistencia_tratativas FOR DELETE TO authenticated USING ((SELECT public.sgg_pode(auth.uid())));