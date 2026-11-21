ALTER TABLE public.manut_preventivas_agendadas
  ADD COLUMN IF NOT EXISTS aviso_cliente_situacao text,
  ADD COLUMN IF NOT EXISTS aviso_cliente_em timestamptz;
COMMENT ON COLUMN public.manut_preventivas_agendadas.aviso_cliente_situacao IS 'Última situação (proximo/vencido) avisada por e-mail ao cliente; gravada só pelo robô.';