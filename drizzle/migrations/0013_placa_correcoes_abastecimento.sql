-- Placas digitadas errado nas fontes de abastecimento (planilha, posto) e a placa correta da frota.
-- placa_correta nula = não é veículo da frota (ex.: "SEM PLACA", "OLEO").
CREATE TABLE public.frota_placa_correcoes (
  placa_origem text PRIMARY KEY,
  placa_correta text,
  motivo text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.frota_placa_correcoes TO authenticated;
GRANT ALL ON public.frota_placa_correcoes TO service_role;
ALTER TABLE public.frota_placa_correcoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY frota_placa_correcoes_ver ON public.frota_placa_correcoes FOR SELECT TO authenticated USING ((SELECT public.sgg_pode(auth.uid())));
CREATE POLICY frota_placa_correcoes_gravar ON public.frota_placa_correcoes FOR ALL TO authenticated
  USING ((SELECT public.sgg_pode(auth.uid()))) WITH CHECK ((SELECT public.sgg_pode(auth.uid())));

CREATE OR REPLACE FUNCTION public.tg_placa_padrao_correcao()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.placa_origem := public.placa_norm(NEW.placa_origem);
  NEW.placa_correta := nullif(public.placa_norm(NEW.placa_correta), '');
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.tg_placa_padrao_correcao() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER a_placa_padrao BEFORE INSERT OR UPDATE ON public.frota_placa_correcoes FOR EACH ROW EXECUTE FUNCTION public.tg_placa_padrao_correcao();

-- Grava a correção e aplica nos lançamentos sem veículo dessa placa (com as permissões do usuário).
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
  INSERT INTO public.frota_placa_correcoes (placa_origem, placa_correta, motivo) VALUES (o, c, nullif(trim(_motivo), ''))
  ON CONFLICT (placa_origem) DO UPDATE SET placa_correta = EXCLUDED.placa_correta, motivo = EXCLUDED.motivo, created_by = auth.uid();
  IF c IS NOT NULL THEN
    UPDATE public.frota_abastecimentos SET placa = c, veiculo_id = v.id, filial_id = coalesce(v.filial_id, filial_id)
    WHERE placa = o AND veiculo_id IS NULL;
    GET DIAGNOSTICS n = ROW_COUNT;
  END IF;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.corrigir_placa_abastecimentos(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.corrigir_placa_abastecimentos(text, text, text) TO authenticated, service_role;