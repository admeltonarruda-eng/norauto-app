CREATE INDEX IF NOT EXISTS billing_cycles_comp_aberto_idx ON public.billing_cycles (competencia) WHERE pago_em IS NULL;
CREATE INDEX IF NOT EXISTS billing_cycles_comp_sem_nf_idx ON public.billing_cycles (competencia) WHERE nf_emitida_em IS NULL;
CREATE INDEX IF NOT EXISTS measurements_status_updated_idx ON public.measurements (status, updated_at DESC);
CREATE INDEX IF NOT EXISTS contracts_status_idx ON public.contracts (status);
CREATE INDEX IF NOT EXISTS escalas_ativo_idx ON public.escalas (ativo);