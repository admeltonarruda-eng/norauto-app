CREATE OR REPLACE FUNCTION public.chassi_norm(_s text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT NULLIF(upper(regexp_replace(coalesce(_s, ''), '[^A-Za-z0-9]', '', 'g')), '')
$$;
GRANT EXECUTE ON FUNCTION public.chassi_norm(text) TO authenticated, service_role;

CREATE INDEX IF NOT EXISTS manut_veiculos_chassi_norm_idx ON public.manut_veiculos (public.chassi_norm(chassi));
CREATE INDEX IF NOT EXISTS fin_financ_ativos_chassi_idx ON public.fin_financ_ativos (chassi);

-- Veículo da frota pelo chassi (completo; ou final único com 8+ caracteres) e, sem chassi, pela placa.
CREATE OR REPLACE FUNCTION public.fin_financ_veiculo_por_chassi(_chassi text, _placa text) RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c text := public.chassi_norm(_chassi); _p text := public.chassi_norm(_placa); _id uuid; _n int;
BEGIN
  IF _c IS NOT NULL THEN
    SELECT id INTO _id FROM public.manut_veiculos WHERE public.chassi_norm(chassi) = _c ORDER BY created_at LIMIT 1;
    IF _id IS NOT NULL THEN RETURN _id; END IF;
    IF length(_c) BETWEEN 8 AND 16 THEN
      SELECT count(*), min(id::text)::uuid INTO _n, _id FROM public.manut_veiculos WHERE public.chassi_norm(chassi) LIKE '%' || _c;
      IF _n = 1 THEN RETURN _id; END IF;
    END IF;
    RETURN NULL; -- chassi informado e não cadastrado: não liga pela placa (evita bem errado)
  END IF;
  IF _p IS NOT NULL THEN
    SELECT id INTO _id FROM public.manut_veiculos WHERE upper(regexp_replace(placa, '[^A-Za-z0-9]', '', 'g')) = _p ORDER BY created_at LIMIT 1;
  END IF;
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.fin_financ_veiculo_por_chassi(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fin_financ_veiculo_por_chassi(text, text) TO service_role;

-- Placa no padrão do sistema, chassi ligado ao veículo cadastrado (placa da frota prevalece) e registro de alterações.
CREATE OR REPLACE FUNCTION public.tg_fin_financ_ativos() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _v record; _vid uuid; _placa_doc text;
BEGIN
  NEW.placa := NULLIF(upper(regexp_replace(coalesce(NEW.placa, ''), '[^A-Za-z0-9]', '', 'g')), '');
  NEW.chassi := public.chassi_norm(NEW.chassi);
  _placa_doc := NEW.placa;
  _vid := public.fin_financ_veiculo_por_chassi(NEW.chassi, NEW.placa);
  IF _vid IS NULL AND NEW.chassi IS NULL AND NEW.veiculo_id IS NOT NULL THEN _vid := NEW.veiculo_id; END IF;
  IF _vid IS NOT NULL THEN
    SELECT * INTO _v FROM public.manut_veiculos WHERE id = _vid;
    NEW.veiculo_id := _vid;
    NEW.placa := coalesce(NULLIF(upper(regexp_replace(coalesce(_v.placa, ''), '[^A-Za-z0-9]', '', 'g')), ''), NEW.placa);
    NEW.chassi := coalesce(public.chassi_norm(_v.chassi), NEW.chassi);
    NEW.renavam := coalesce(NULLIF(NEW.renavam, ''), _v.renavam);
    NEW.ano_modelo := coalesce(NULLIF(NEW.ano_modelo, ''), _v.ano_modelo);
    IF _placa_doc IS NOT NULL AND _placa_doc <> NEW.placa THEN
      INSERT INTO public.fin_financ_eventos (contrato_id, tipo, descricao, dados, usuario)
      VALUES (NEW.contrato_id, 'ativo', 'Placa ' || _placa_doc || ' trocada pela placa cadastrada na frota para o chassi ' || NEW.chassi || ': ' || NEW.placa,
        jsonb_build_object('placa_informada', _placa_doc, 'placa_frota', NEW.placa, 'chassi', NEW.chassi, 'veiculo_id', _vid), auth.uid());
    END IF;
  ELSIF NEW.chassi IS NOT NULL THEN
    NEW.veiculo_id := NULL; -- chassi não cadastrado na frota: não fica ligado a outro veículo
  END IF;
  NEW.placa_norm := NEW.placa;
  NEW.updated_at := now();
  IF TG_OP = 'UPDATE' AND (OLD.placa, OLD.chassi, OLD.nota_fiscal, OLD.veiculo_id) IS DISTINCT FROM (NEW.placa, NEW.chassi, NEW.nota_fiscal, NEW.veiculo_id) THEN
    INSERT INTO public.fin_financ_eventos (contrato_id, tipo, descricao, dados, usuario)
    VALUES (NEW.contrato_id, 'ativo', CASE WHEN NEW.veiculo_id IS NOT NULL AND OLD.veiculo_id IS DISTINCT FROM NEW.veiculo_id THEN 'Bem ligado ao veículo ' || coalesce(NEW.placa, '') || ' da frota pelo chassi' ELSE 'Bem atualizado: ' || coalesce(NEW.descricao, NEW.modelo, 'ativo') END,
      jsonb_build_object('placa', NEW.placa, 'chassi', NEW.chassi, 'nota_fiscal', NEW.nota_fiscal, 'veiculo_id', NEW.veiculo_id), auth.uid());
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_fin_financ_ativos() FROM PUBLIC, anon, authenticated;

-- Veículo cadastrado ou com chassi/placa alterados na frota: liga os bens financiados com aquele chassi.
CREATE OR REPLACE FUNCTION public.tg_manut_veiculos_fin_ativos() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.chassi_norm(NEW.chassi) IS NOT NULL THEN
    UPDATE public.fin_financ_ativos a SET updated_at = now()
    WHERE a.veiculo_id = NEW.id OR (a.chassi IS NOT NULL AND (a.chassi = public.chassi_norm(NEW.chassi) OR (length(a.chassi) BETWEEN 8 AND 16 AND public.chassi_norm(NEW.chassi) LIKE '%' || a.chassi)));
  ELSE
    UPDATE public.fin_financ_ativos a SET updated_at = now() WHERE a.veiculo_id = NEW.id;
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.tg_manut_veiculos_fin_ativos() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS manut_veiculos_fin_ativos ON public.manut_veiculos;
CREATE TRIGGER manut_veiculos_fin_ativos AFTER INSERT OR UPDATE OF chassi, placa ON public.manut_veiculos
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_veiculos_fin_ativos();

-- Bens já gravados passam pela mesma regra.
UPDATE public.fin_financ_ativos SET updated_at = now();