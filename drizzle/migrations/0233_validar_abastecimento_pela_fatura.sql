ALTER TABLE public.frota_abastecimentos
  ADD COLUMN IF NOT EXISTS validado_fornecedor_em timestamptz,
  ADD COLUMN IF NOT EXISTS validado_fornecedor_por uuid,
  ADD COLUMN IF NOT EXISTS validado_fornecedor_motivo text;

CREATE OR REPLACE FUNCTION public.frota_abastecimento_trava_validado()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF OLD.validado_fornecedor_em IS NULL THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF auth.uid() IS NULL THEN
    -- robôs/sincronizações: o lançamento validado pelo fornecedor fica como está
    IF TG_OP = 'DELETE' THEN RETURN NULL; END IF;
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Lançamento validado pela fatura do fornecedor: não pode mais ser alterado nem excluído.';
END $$;
REVOKE ALL ON FUNCTION public.frota_abastecimento_trava_validado() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS z_trava_validado_fornecedor ON public.frota_abastecimentos;
CREATE TRIGGER z_trava_validado_fornecedor BEFORE UPDATE OR DELETE ON public.frota_abastecimentos
  FOR EACH ROW EXECUTE FUNCTION public.frota_abastecimento_trava_validado();

CREATE OR REPLACE FUNCTION public.abastecimento_validar_pela_fatura(_id uuid, _km integer, _litros numeric, _valor numeric, _motivo text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE a public.frota_abastecimentos%ROWTYPE; k public.frota_abastecimentos%ROWTYPE;
  nl numeric; nv numeric; nk integer; manter uuid; x record; mot text;
BEGIN
  SELECT * INTO a FROM public.frota_abastecimentos WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lançamento não encontrado.'; END IF;
  IF NOT public.abastecimento_pode_ajustar(auth.uid(), a.filial_id) THEN RAISE EXCEPTION 'Sem permissão para validar este lançamento.'; END IF;
  IF a.validado_fornecedor_em IS NOT NULL THEN RAISE EXCEPTION 'Este lançamento já foi validado pela fatura do fornecedor.'; END IF;
  IF _km IS NOT NULL AND _km <= 0 THEN RAISE EXCEPTION 'Km inválido.'; END IF;
  mot := coalesce(nullif(trim(_motivo), ''), 'Validado pela fatura do fornecedor');
  nl := coalesce(_litros, a.litros); nv := coalesce(_valor, a.valor_total); nk := coalesce(_km, a.km);
  manter := a.id;
  -- Já existe um lançamento igual à fatura? Ele é o correto.
  SELECT id INTO manter FROM public.frota_abastecimentos
   WHERE id <> a.id AND placa_norm(placa) = placa_norm(a.placa) AND data = a.data AND coalesce(km, -1) = coalesce(nk, -1)
     AND round(litros, 2) = round(nl, 2) AND round(valor_total, 2) = round(nv, 2)
   ORDER BY (validado_fornecedor_em IS NOT NULL) DESC, created_at LIMIT 1;
  IF manter IS NULL THEN manter := a.id; END IF;
  -- Exclui os lançamentos errados do mesmo abastecimento (registrado; o robô não traz de volta).
  FOR x IN SELECT id FROM public.frota_abastecimentos
    WHERE id <> manter AND validado_fornecedor_em IS NULL AND placa_norm(placa) = placa_norm(a.placa) AND data = a.data
      AND (id = a.id OR (round(litros, 2) = round(nl, 2) AND round(valor_total, 2) = round(nv, 2)))
  LOOP
    PERFORM public.abastecimento_aplicar_ajuste_interno(x.id, NULL, NULL, NULL, true, 'duplicada_fatura',
      mot || ' — lançamento errado/repetido excluído; mantido o que confere com a fatura.', 'alta', false, auth.uid());
  END LOOP;
  SELECT * INTO k FROM public.frota_abastecimentos WHERE id = manter;
  IF k.km IS DISTINCT FROM nk OR round(k.litros, 2) <> round(nl, 2) OR round(k.valor_total, 2) <> round(nv, 2) THEN
    PERFORM public.abastecimento_corrigir_pela_fatura(manter, nk, nl, nv, mot);
  ELSIF k.veiculo_id IS NOT NULL AND nk IS NOT NULL THEN
    BEGIN PERFORM public.subir_km_veiculo(k.veiculo_id, nk, 'fatura_posto'); EXCEPTION WHEN others THEN NULL; END;
  END IF;
  UPDATE public.frota_abastecimentos SET validado_fornecedor_em = now(), validado_fornecedor_por = auth.uid(), validado_fornecedor_motivo = mot WHERE id = manter;
  RETURN manter;
END $$;
REVOKE ALL ON FUNCTION public.abastecimento_validar_pela_fatura(uuid, integer, numeric, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.abastecimento_validar_pela_fatura(uuid, integer, numeric, numeric, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.abastecimento_desfazer_ajuste(_ajuste uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE j public.frota_abastecimento_ajustes%ROWTYPE; r public.frota_abastecimentos%ROWTYPE;
BEGIN
  SELECT * INTO j FROM public.frota_abastecimento_ajustes WHERE id = _ajuste FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Correção não encontrada.'; END IF;
  IF NOT public.abastecimento_pode_ajustar(auth.uid(), j.filial_id) THEN RAISE EXCEPTION 'Sem permissão para desfazer esta correção.'; END IF;
  IF j.status NOT IN ('aplicada','mantido') THEN RAISE EXCEPTION 'Esta correção já não está ativa.'; END IF;
  IF j.regra = 'duplicada_fatura' THEN RAISE EXCEPTION 'Exclusão feita pela validação da fatura do fornecedor: não pode ser desfeita.'; END IF;
  IF j.status = 'aplicada' THEN
    BEGIN
      IF j.excluido THEN
        r := jsonb_populate_record(NULL::public.frota_abastecimentos, j.dados_originais);
        INSERT INTO public.frota_abastecimentos SELECT r.*;
        UPDATE public.frota_abastecimento_ajustes SET abastecimento_id = r.id WHERE id = j.id;
      ELSIF j.abastecimento_id IS NOT NULL THEN
        UPDATE public.frota_abastecimentos SET litros = j.litros_orig, valor_total = j.valor_orig, combustivel = j.combustivel_orig,
          km = CASE WHEN j.km_novo IS NOT NULL THEN j.km_orig ELSE km END
        WHERE id = j.abastecimento_id;
      END IF;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'Não dá para desfazer: os valores originais ficariam iguais a outro lançamento já existente.';
    END;
  END IF;
  UPDATE public.frota_abastecimento_ajustes SET status = 'desfeita', decidido_por = auth.uid(), decidido_em = now() WHERE id = j.id;
END $function$;