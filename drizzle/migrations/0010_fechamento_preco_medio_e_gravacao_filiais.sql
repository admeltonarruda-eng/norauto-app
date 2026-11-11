ALTER TABLE public.frota_postos
  ADD COLUMN IF NOT EXISTS periodicidade_fechamento text NOT NULL DEFAULT 'mensal';
ALTER TABLE public.frota_postos
  ADD CONSTRAINT frota_postos_periodicidade_chk CHECK (periodicidade_fechamento IN ('semanal','quinzenal','mensal'));
COMMENT ON COLUMN public.frota_postos.preco_litro IS 'Optional contract reference price; the closing price is the weighted average of system fill-ups per product.';

ALTER TABLE public.frota_posto_medicoes ADD COLUMN IF NOT EXISTS periodo_fim date;
COMMENT ON COLUMN public.frota_posto_medicoes.competencia IS 'Start date of the closing period (weekly, biweekly or monthly).';

-- Writes accept any filial the user is allowed to (filiais_permitidas), not only the one picked in the header switcher.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT tablename, policyname, with_check FROM pg_policies
     WHERE schemaname = 'public' AND with_check LIKE '%filiais_efetivas%'
  LOOP
    EXECUTE format('ALTER POLICY %I ON public.%I WITH CHECK (%s)', r.policyname, r.tablename,
      replace(r.with_check, 'filiais_efetivas', 'filiais_permitidas'));
  END LOOP;
END $$;