CREATE OR REPLACE FUNCTION public.abastecimento_editar_km_combustivel_fatura(_item uuid, _km integer, _combustivel text, _motivo text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _u uuid := auth.uid(); it frota_fatura_posto_itens%ROWTYPE; a frota_abastecimentos%ROWTYPE;
  _veic_km integer; _km_st text; _comb text; nid uuid;
BEGIN
  IF _u IS NULL OR NOT (public.has_role(_u, 'admin') OR public.has_role(_u, 'gerente_geral')) THEN
    RAISE EXCEPTION 'Somente admin ou gerente geral pode corrigir km e combustível.'; END IF;
  IF nullif(trim(_motivo), '') IS NULL THEN RAISE EXCEPTION 'Informe o motivo da correção.'; END IF;
  IF _km IS NOT NULL AND (_km <= 0 OR _km > 5000000) THEN RAISE EXCEPTION 'Km inválido.'; END IF;
  _comb := nullif(trim(_combustivel), '');
  IF _comb IS NOT NULL AND _comb NOT IN ('Diesel S10','Diesel S500','Arla 32','Gasolina','Álcool','Elétrico','Óleos e aditivos') THEN
    RAISE EXCEPTION 'Combustível inválido.'; END IF;

  SELECT * INTO it FROM frota_fatura_posto_itens WHERE id = _item FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Linha da fatura não encontrada.'; END IF;
  IF EXISTS (SELECT 1 FROM frota_fatura_aprovacoes WHERE fatura_id = it.fatura_id) THEN RAISE EXCEPTION 'Fatura já assinada: a linha não pode ser editada.'; END IF;
  IF it.abastecimento_id IS NULL THEN RAISE EXCEPTION 'Lance a linha no sistema antes de corrigir km ou combustível.'; END IF;
  SELECT * INTO a FROM frota_abastecimentos WHERE id = it.abastecimento_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lançamento não encontrado.'; END IF;
  IF a.validado_fornecedor_em IS NOT NULL THEN RAISE EXCEPTION 'O lançamento desta linha já foi validado pela fatura e está travado.'; END IF;
  IF NOT (public.ve_tudo(_u) OR public.filial_visivel(_u, a.filial_id)) THEN RAISE EXCEPTION 'Sem acesso a este lançamento.'; END IF;

  -- Combustível: ajuste auditado (pode ser desfeito pelo histórico).
  IF _comb IS NOT NULL AND upper(coalesce(a.combustivel, '')) IS DISTINCT FROM upper(_comb) THEN
    nid := public.abastecimento_aplicar_ajuste_interno(a.id, NULL, NULL, _comb, false, 'fatura_posto',
      'Correção de combustível pela conferência: ' || _motivo, 'alta', false, _u);
    UPDATE frota_fatura_posto_itens SET produto = _comb,
      diferencas = coalesce(diferencas, '{}'::jsonb) || jsonb_build_object('produto_original', coalesce(diferencas->'produto_original', to_jsonb(it.produto)))
    WHERE id = _item;
  END IF;

  -- Km: registrado no histórico de ajustes com o valor antigo.
  IF _km IS NOT NULL AND a.km IS DISTINCT FROM _km THEN
    SELECT km_atual INTO _veic_km FROM manut_veiculos WHERE id = a.veiculo_id;
    BEGIN
      UPDATE frota_abastecimentos SET km = _km WHERE id = a.id;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'Com esse km o lançamento ficaria igual a outro já existente.';
    END;
    INSERT INTO frota_abastecimento_ajustes (abastecimento_id, origem, origem_id, filial_id, placa, data, litros_orig, valor_orig, combustivel_orig,
      litros_novo, valor_novo, combustivel_novo, km_orig, km_novo, excluido, dados_originais, regra, motivo, confianca, automatica, status, criado_por)
    SELECT a.id, a.origem, a.origem_id, a.filial_id, a.placa, a.data, f.litros, f.valor_total, f.combustivel,
      f.litros, f.valor_total, f.combustivel, a.km, _km, false, jsonb_build_object('km_orig', a.km, 'km_novo', _km), 'fatura_posto_km',
      'Correção de km pela conferência: ' || _motivo, 'alta', false, 'aplicada', _u
    FROM frota_abastecimentos f WHERE f.id = a.id;
    UPDATE frota_fatura_posto_itens SET km = _km,
      diferencas = coalesce(diferencas, '{}'::jsonb) || jsonb_build_object('km_original', coalesce(diferencas->'km_original', to_jsonb(it.km)))
    WHERE id = _item;
    IF a.veiculo_id IS NOT NULL THEN
      IF _km > coalesce(_veic_km, 0) THEN
        BEGIN _km_st := public.subir_km_veiculo(a.veiculo_id, _km, 'fatura_posto'); EXCEPTION WHEN others THEN _km_st := 'nao_alterado'; END;
      ELSIF _veic_km IS NOT NULL AND a.km = _veic_km AND _km < _veic_km THEN
        PERFORM public.corrigir_km_veiculo(a.veiculo_id, _km, 'Correção de km pela conferência da fatura: ' || _motivo);
        _km_st := 'reduzido';
      END IF;
    END IF;
  END IF;

  UPDATE frota_fatura_posto_itens SET situacao = 'confere' WHERE id = _item;
  RETURN jsonb_build_object('ok', true, 'km', _km_st, 'combustivel', _comb IS NOT NULL);
END $function$;
REVOKE ALL ON FUNCTION public.abastecimento_editar_km_combustivel_fatura(uuid, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.abastecimento_editar_km_combustivel_fatura(uuid, integer, text, text) TO authenticated;