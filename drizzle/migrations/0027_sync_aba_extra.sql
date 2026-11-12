ALTER TABLE public.abastecimento_sync_execucoes
  ADD COLUMN IF NOT EXISTS aba_extra_lidas integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS aba_extra_ignoradas integer NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.abastecimento_sync_execucoes.aba_extra_lidas IS 'Linhas lidas da aba BASE_ABASTECIMENTO EXPORTAÇÃO';
COMMENT ON COLUMN public.abastecimento_sync_execucoes.aba_extra_ignoradas IS 'Linhas da aba extra não importadas por já existirem (mesma placa, dia, litros e valor) ou inválidas';