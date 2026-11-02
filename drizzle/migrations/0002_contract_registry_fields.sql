ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS empresa_norauto text,
  ADD COLUMN IF NOT EXISTS uf text,
  ADD COLUMN IF NOT EXISTS vigencia_meses integer,
  ADD COLUMN IF NOT EXISTS prazo_indeterminado boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS proximo_reajuste date,
  ADD COLUMN IF NOT EXISTS situacao_reajuste text,
  ADD COLUMN IF NOT EXISTS mes_reajuste text,
  ADD COLUMN IF NOT EXISTS criterio_reajuste text,
  ADD COLUMN IF NOT EXISTS termos_aditivos integer;
COMMENT ON COLUMN public.contracts.empresa_norauto IS 'Norauto entity that signs the contract (Rent a Car / Logística).';
COMMENT ON COLUMN public.contracts.contratada IS 'Client company of the contract (displayed as the contract company).';