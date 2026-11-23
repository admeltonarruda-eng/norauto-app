CREATE TABLE public.abastecimento_sync_snapshot (
  id text PRIMARY KEY,
  hashes jsonb NOT NULL DEFAULT '{}'::jsonb,
  linhas integer NOT NULL DEFAULT 0,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.abastecimento_sync_snapshot TO service_role;
ALTER TABLE public.abastecimento_sync_snapshot ENABLE ROW LEVEL SECURITY;