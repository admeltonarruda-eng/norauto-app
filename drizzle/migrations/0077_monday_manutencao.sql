CREATE TABLE public.monday_manutencao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id text NOT NULL UNIQUE,
  quadro text NOT NULL CHECK (quadro IN ('controle','servico')),
  placa text,
  veiculo_id uuid,
  filial_id uuid,
  intervalo_km integer,
  km_ultima integer,
  data_ultima date,
  data_proxima date,
  descricao text,
  atualizado_monday timestamptz,
  importado_em timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.monday_manutencao IS 'Espelho somente leitura dos quadros de manutenção do monday.com; nunca altera planos ou agendas.';
GRANT SELECT ON public.monday_manutencao TO authenticated;
GRANT ALL ON public.monday_manutencao TO service_role;
ALTER TABLE public.monday_manutencao ENABLE ROW LEVEL SECURITY;
CREATE POLICY monday_manutencao_filial ON public.monday_manutencao FOR SELECT TO authenticated
USING ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT public.filiais_efetivas(auth.uid())))));