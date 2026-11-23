CREATE TABLE public.epi_pedido_links (
  filial_id uuid PRIMARY KEY REFERENCES public.filiais(id),
  token text NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(32), 'hex'),
  ativo boolean NOT NULL DEFAULT true,
  criado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.epi_pedido_links TO authenticated;
GRANT ALL ON public.epi_pedido_links TO service_role;
ALTER TABLE public.epi_pedido_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY epi_pl_ler ON public.epi_pedido_links FOR SELECT TO authenticated USING ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR filial_id IN (SELECT public.filiais_efetivas(auth.uid()))));
CREATE POLICY epi_pl_gravar ON public.epi_pedido_links FOR INSERT TO authenticated WITH CHECK ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR filial_id IN (SELECT public.filiais_permitidas(auth.uid()))));
CREATE POLICY epi_pl_editar ON public.epi_pedido_links FOR UPDATE TO authenticated USING ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR filial_id IN (SELECT public.filiais_permitidas(auth.uid())))) WITH CHECK ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR filial_id IN (SELECT public.filiais_permitidas(auth.uid()))));
ALTER TABLE public.epi_solicitacoes ADD COLUMN origem text NOT NULL DEFAULT 'sistema' CHECK (origem IN ('sistema','celular'));