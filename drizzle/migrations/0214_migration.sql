CREATE TABLE public.sst_cipa_mandatos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  filial_id uuid NOT NULL REFERENCES public.filiais(id),
  inicio date NOT NULL, fim date NOT NULL,
  observacoes text NOT NULL DEFAULT '',
  criado_por uuid DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (fim > inicio)
);
CREATE TABLE public.sst_cipa_membros (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandato_id uuid NOT NULL REFERENCES public.sst_cipa_mandatos(id) ON DELETE CASCADE,
  colaborador_id uuid NOT NULL REFERENCES public.sgg_colaboradores(id),
  papel text NOT NULL CHECK (papel IN ('presidente','vice','secretario','titular','suplente')),
  representacao text NOT NULL CHECK (representacao IN ('empregador','empregados')),
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (mandato_id, colaborador_id)
);
CREATE TABLE public.sst_cipa_reunioes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandato_id uuid NOT NULL REFERENCES public.sst_cipa_mandatos(id) ON DELETE CASCADE,
  data date NOT NULL,
  tipo text NOT NULL DEFAULT 'ordinaria' CHECK (tipo IN ('ordinaria','extraordinaria')),
  pauta text NOT NULL DEFAULT '', ata text NOT NULL DEFAULT '',
  realizada boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.sst_dds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  filial_id uuid NOT NULL REFERENCES public.filiais(id),
  data date NOT NULL DEFAULT current_date,
  tema text NOT NULL, conteudo text NOT NULL DEFAULT '',
  conduzido_por text NOT NULL DEFAULT '',
  token text NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(32), 'hex'),
  encerrado boolean NOT NULL DEFAULT false,
  criado_por uuid DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.sst_dds_presencas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dds_id uuid NOT NULL REFERENCES public.sst_dds(id) ON DELETE CASCADE,
  colaborador_id uuid NOT NULL REFERENCES public.sgg_colaboradores(id),
  origem text NOT NULL DEFAULT 'manual' CHECK (origem IN ('manual','qr')),
  registrado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (dds_id, colaborador_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sst_cipa_mandatos, public.sst_cipa_membros, public.sst_cipa_reunioes, public.sst_dds TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.sst_dds_presencas TO authenticated;
GRANT ALL ON public.sst_cipa_mandatos, public.sst_cipa_membros, public.sst_cipa_reunioes, public.sst_dds, public.sst_dds_presencas TO service_role;
ALTER TABLE public.sst_cipa_mandatos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sst_cipa_membros ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sst_cipa_reunioes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sst_dds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sst_dds_presencas ENABLE ROW LEVEL SECURITY;
CREATE POLICY cipa_mand_ler ON public.sst_cipa_mandatos FOR SELECT TO authenticated USING ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR filial_id IN (SELECT public.filiais_efetivas(auth.uid()))));
CREATE POLICY cipa_mand_gravar ON public.sst_cipa_mandatos FOR ALL TO authenticated USING ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR filial_id IN (SELECT public.filiais_permitidas(auth.uid())))) WITH CHECK ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR filial_id IN (SELECT public.filiais_permitidas(auth.uid()))));
CREATE POLICY cipa_memb_todos ON public.sst_cipa_membros FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.sst_cipa_mandatos m WHERE m.id = mandato_id)) WITH CHECK (EXISTS (SELECT 1 FROM public.sst_cipa_mandatos m WHERE m.id = mandato_id));
CREATE POLICY cipa_reun_todos ON public.sst_cipa_reunioes FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.sst_cipa_mandatos m WHERE m.id = mandato_id)) WITH CHECK (EXISTS (SELECT 1 FROM public.sst_cipa_mandatos m WHERE m.id = mandato_id));
CREATE POLICY dds_ler ON public.sst_dds FOR SELECT TO authenticated USING ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR filial_id IN (SELECT public.filiais_efetivas(auth.uid()))));
CREATE POLICY dds_gravar ON public.sst_dds FOR ALL TO authenticated USING ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR filial_id IN (SELECT public.filiais_permitidas(auth.uid())))) WITH CHECK ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR filial_id IN (SELECT public.filiais_permitidas(auth.uid()))));
CREATE POLICY dds_pres_todos ON public.sst_dds_presencas FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.sst_dds d WHERE d.id = dds_id)) WITH CHECK (EXISTS (SELECT 1 FROM public.sst_dds d WHERE d.id = dds_id AND NOT d.encerrado));
CREATE INDEX sst_dds_data_idx ON public.sst_dds(data DESC);