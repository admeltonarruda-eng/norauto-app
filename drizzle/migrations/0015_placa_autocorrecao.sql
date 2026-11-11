-- Correções de placa aprendidas: manuais (confirmadas) ou automáticas (por evidência: placa parecida + hodômetro + motorista).
ALTER TABLE public.frota_placa_correcoes
  ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'manual' CHECK (origem IN ('manual', 'automatica')),
  ADD COLUMN IF NOT EXISTS confianca numeric,
  ADD COLUMN IF NOT EXISTS evidencias jsonb,
  ADD COLUMN IF NOT EXISTS rejeitada boolean NOT NULL DEFAULT false;

-- Placa como veio da fonte quando o lançamento foi corrigido (permite desfazer).
ALTER TABLE public.frota_abastecimentos ADD COLUMN IF NOT EXISTS placa_lida text;

CREATE OR REPLACE FUNCTION public.corrigir_placa_abastecimentos(_origem text, _correta text, _motivo text)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  o text := public.placa_norm(_origem);
  c text := nullif(public.placa_norm(_correta), '');
  v record; n integer := 0;
BEGIN
  IF NOT public.sgg_pode(auth.uid()) THEN RAISE EXCEPTION 'Sem permissão.'; END IF;
  IF o = '' THEN RAISE EXCEPTION 'Informe a placa do lançamento.'; END IF;
  IF c IS NOT NULL THEN
    SELECT id, filial_id INTO v FROM public.manut_veiculos WHERE placa = c;
    IF NOT FOUND THEN RAISE EXCEPTION 'A placa % não está cadastrada na frota.', c; END IF;
  END IF;
  INSERT INTO public.frota_placa_correcoes (placa_origem, placa_correta, motivo, origem, confianca, evidencias, rejeitada)
  VALUES (o, c, nullif(trim(_motivo), ''), 'manual', NULL, NULL, false)
  ON CONFLICT (placa_origem) DO UPDATE SET placa_correta = EXCLUDED.placa_correta, motivo = EXCLUDED.motivo, created_by = auth.uid(),
    origem = 'manual', confianca = NULL, evidencias = NULL, rejeitada = false;
  IF c IS NOT NULL THEN
    UPDATE public.frota_abastecimentos SET placa = c, placa_lida = coalesce(placa_lida, o), veiculo_id = v.id, filial_id = coalesce(v.filial_id, filial_id)
    WHERE placa = o AND veiculo_id IS NULL;
    GET DIAGNOSTICS n = ROW_COUNT;
  END IF;
  RETURN n;
END;
$$;

-- Desfaz uma correção: os lançamentos voltam para a placa lida e ficam sem veículo.
-- Correção automática desfeita fica marcada como rejeitada (o sistema não volta a aplicá-la sozinho).
CREATE OR REPLACE FUNCTION public.desfazer_correcao_placa(_origem text)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  o text := public.placa_norm(_origem);
  r record; n integer := 0;
BEGIN
  IF NOT public.sgg_pode(auth.uid()) THEN RAISE EXCEPTION 'Sem permissão.'; END IF;
  SELECT * INTO r FROM public.frota_placa_correcoes WHERE placa_origem = o;
  IF NOT FOUND THEN RAISE EXCEPTION 'Não há correção para a placa %.', o; END IF;
  IF r.placa_correta IS NOT NULL THEN
    UPDATE public.frota_abastecimentos SET placa = o, placa_lida = NULL, veiculo_id = NULL, filial_id = NULL
    WHERE placa_lida = o AND placa = r.placa_correta;
    GET DIAGNOSTICS n = ROW_COUNT;
  END IF;
  IF r.origem = 'automatica' AND r.placa_correta IS NOT NULL THEN
    UPDATE public.frota_placa_correcoes SET rejeitada = true, created_by = auth.uid() WHERE placa_origem = o;
  ELSE
    DELETE FROM public.frota_placa_correcoes WHERE placa_origem = o;
  END IF;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.desfazer_correcao_placa(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.desfazer_correcao_placa(text) TO authenticated, service_role;