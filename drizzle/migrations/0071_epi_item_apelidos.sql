CREATE TABLE public.epi_item_apelidos (
  texto_norm text PRIMARY KEY,
  item_id uuid NOT NULL REFERENCES public.epi_itens(id),
  usos int NOT NULL DEFAULT 1,
  atualizado_por uuid DEFAULT auth.uid(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.epi_item_apelidos TO authenticated;
GRANT ALL ON public.epi_item_apelidos TO service_role;
ALTER TABLE public.epi_item_apelidos ENABLE ROW LEVEL SECURITY;
CREATE POLICY ler ON public.epi_item_apelidos FOR SELECT TO authenticated USING ((SELECT public.sgg_pode(auth.uid())));
CREATE POLICY gravar ON public.epi_item_apelidos FOR INSERT TO authenticated WITH CHECK ((SELECT public.sgg_pode(auth.uid())));
CREATE POLICY editar ON public.epi_item_apelidos FOR UPDATE TO authenticated USING ((SELECT public.sgg_pode(auth.uid())));