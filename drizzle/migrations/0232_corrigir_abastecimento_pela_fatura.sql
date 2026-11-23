ALTER TABLE public.frota_abastecimento_ajustes ADD COLUMN IF NOT EXISTS km_orig integer, ADD COLUMN IF NOT EXISTS km_novo integer;

CREATE OR REPLACE FUNCTION public.abastecimento_corrigir_pela_fatura(_id uuid, _km integer, _litros numeric, _valor numeric, _motivo text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE a public.frota_abastecimentos%ROWTYPE; nid uuid;
BEGIN
  SELECT * INTO a FROM public.frota_abastecimentos WHERE id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lançamento não encontrado.'; END IF;
  IF NOT public.abastecimento_pode_ajustar(auth.uid(), a.filial_id) THEN RAISE EXCEPTION 'Sem permissão para corrigir este lançamento.'; END IF;
  IF _km IS NOT NULL AND _km <= 0 THEN RAISE EXCEPTION 'Km inválido.'; END IF;
  nid := public.abastecimento_aplicar_ajuste_interno(_id, _litros, _valor, NULL, false, 'fatura_posto', _motivo, 'alta', false, auth.uid());
  IF _km IS NOT NULL AND _km IS DISTINCT FROM a.km THEN
    BEGIN
      UPDATE public.frota_abastecimentos SET km = _km WHERE id = _id;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'Com esse km o lançamento ficaria igual a outro já existente.';
    END;
    UPDATE public.frota_abastecimento_ajustes SET km_orig = a.km, km_novo = _km WHERE id = nid;
    IF a.veiculo_id IS NOT NULL THEN
      BEGIN PERFORM public.subir_km_veiculo(a.veiculo_id, _km, 'fatura_posto'); EXCEPTION WHEN others THEN NULL; END;
    END IF;
  END IF;
  RETURN nid;
END $$;
REVOKE ALL ON FUNCTION public.abastecimento_corrigir_pela_fatura(uuid, integer, numeric, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.abastecimento_corrigir_pela_fatura(uuid, integer, numeric, numeric, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.abastecimento_desfazer_ajuste(_ajuste uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE j public.frota_abastecimento_ajustes%ROWTYPE; r public.frota_abastecimentos%ROWTYPE;
BEGIN
  SELECT * INTO j FROM public.frota_abastecimento_ajustes WHERE id = _ajuste FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Correção não encontrada.'; END IF;
  IF NOT public.abastecimento_pode_ajustar(auth.uid(), j.filial_id) THEN RAISE EXCEPTION 'Sem permissão para desfazer esta correção.'; END IF;
  IF j.status NOT IN ('aplicada','mantido') THEN RAISE EXCEPTION 'Esta correção já não está ativa.'; END IF;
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