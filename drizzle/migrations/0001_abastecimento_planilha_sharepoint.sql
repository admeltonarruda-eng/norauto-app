ALTER TABLE public.frota_abastecimentos
  ADD COLUMN IF NOT EXISTS contrato_ref text,
  ADD COLUMN IF NOT EXISTS nf_numero text,
  ADD COLUMN IF NOT EXISTS local_ref text;

CREATE TABLE public.abastecimento_sync_execucoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fonte text NOT NULL DEFAULT 'sharepoint_base_abastecimento',
  gatilho text NOT NULL CHECK (gatilho IN ('automatico', 'manual')),
  usuario uuid,
  iniciado_em timestamptz NOT NULL DEFAULT now(),
  concluido_em timestamptz,
  status text NOT NULL DEFAULT 'rodando' CHECK (status IN ('rodando', 'ok', 'erro', 'ignorado')),
  linhas_lidas integer NOT NULL DEFAULT 0,
  inseridos integer NOT NULL DEFAULT 0,
  atualizados integer NOT NULL DEFAULT 0,
  sem_mudanca integer NOT NULL DEFAULT 0,
  ignorados integer NOT NULL DEFAULT 0,
  fora_da_planilha integer NOT NULL DEFAULT 0,
  sem_veiculo integer NOT NULL DEFAULT 0,
  amostra_ignorados jsonb NOT NULL DEFAULT '[]'::jsonb,
  erro text
);
GRANT SELECT ON public.abastecimento_sync_execucoes TO authenticated;
GRANT ALL ON public.abastecimento_sync_execucoes TO service_role;
ALTER TABLE public.abastecimento_sync_execucoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY abastecimento_sync_ver ON public.abastecimento_sync_execucoes
  FOR SELECT TO authenticated USING (public.sgg_pode(auth.uid()) OR public.tem_permissao(auth.uid(), 'abastecimento', 'ver'));
CREATE INDEX abastecimento_sync_execucoes_inicio ON public.abastecimento_sync_execucoes (iniciado_em DESC);