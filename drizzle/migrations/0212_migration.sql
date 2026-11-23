CREATE TABLE public.epi_exigencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  funcao text NOT NULL,
  item_id uuid NOT NULL REFERENCES public.epi_itens(id),
  risco text NOT NULL DEFAULT '',
  ativo boolean NOT NULL DEFAULT true,
  criado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (funcao, item_id)
);
GRANT SELECT, INSERT, UPDATE ON public.epi_exigencias TO authenticated;
GRANT ALL ON public.epi_exigencias TO service_role;
ALTER TABLE public.epi_exigencias ENABLE ROW LEVEL SECURITY;
CREATE POLICY epi_exig_ler ON public.epi_exigencias FOR SELECT TO authenticated USING ((SELECT public.sgg_pode(auth.uid())));
CREATE POLICY epi_exig_criar ON public.epi_exigencias FOR INSERT TO authenticated WITH CHECK ((SELECT public.sgg_pode(auth.uid())));
CREATE POLICY epi_exig_editar ON public.epi_exigencias FOR UPDATE TO authenticated USING ((SELECT public.sgg_pode(auth.uid()))) WITH CHECK ((SELECT public.sgg_pode(auth.uid())));