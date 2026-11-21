ALTER TABLE public.qqp_items ADD COLUMN IF NOT EXISTS km_modo text CHECK (km_modo IN ('mensal','global'));
ALTER TABLE public.qqp_items ADD COLUMN IF NOT EXISTS km_franquia_veiculo numeric CHECK (km_franquia_veiculo IS NULL OR km_franquia_veiculo >= 0);
COMMENT ON COLUMN public.qqp_items.km_modo IS 'Linha de cobrança de km rodado: mensal ou global (acumulado do contrato). Null = linha comum.';
COMMENT ON COLUMN public.qqp_items.km_franquia_veiculo IS 'Franquia de km por veículo por mês; a franquia do contrato é este valor × nº de veículos.';