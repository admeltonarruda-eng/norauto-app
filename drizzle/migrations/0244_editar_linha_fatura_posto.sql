CREATE OR REPLACE FUNCTION public.abastecimento_editar_linha_fatura(_item uuid, _placa text, _quantidade numeric, _unidade text, _valor numeric, _motivo text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  _u uuid := auth.uid(); it frota_fatura_posto_itens%ROWTYPE; a frota_abastecimentos%ROWTYPE; v record;
  _litros numeric; _pn text; nid uuid; _km_st text; _lanc jsonb;
BEGIN
  IF _u IS NULL OR NOT public.sgg_pode(_u) THEN RAISE EXCEPTION 'Sem permissão para editar linhas da fatura.'; END IF;
  IF nullif(trim(_motivo), '') IS NULL THEN RAISE EXCEPTION 'Informe o motivo da correção.'; END IF;
  IF coalesce(_quantidade, 0) <= 0 THEN RAISE EXCEPTION 'Quantidade inválida.'; END IF;
  IF _valor IS NULL OR _valor < 0 THEN RAISE EXCEPTION 'Valor inválido.'; END IF;
  IF _unidade NOT IN ('litro', 'balde') THEN RAISE EXCEPTION 'Unidade inválida.'; END IF;
  _litros := round(CASE WHEN _unidade = 'balde' THEN _quantidade * 20 ELSE _quantidade END, 3);

  SELECT * INTO it FROM frota_fatura_posto_itens WHERE id = _item FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Linha da fatura não encontrada.'; END IF;
  IF EXISTS (SELECT 1 FROM frota_fatura_aprovacoes WHERE fatura_id = it.fatura_id) THEN RAISE EXCEPTION 'Fatura já assinada: a linha não pode ser editada.'; END IF;

  _pn := public.placa_norm(_placa);
  SELECT id, placa, filial_id INTO v FROM manut_veiculos WHERE public.placa_norm(placa) = _pn LIMIT 1;
  IF v.id IS NULL THEN RAISE EXCEPTION 'Placa % não está cadastrada na frota.', _pn; END IF;
  IF NOT (public.ve_tudo(_u) OR public.filial_visivel(_u, v.filial_id)) THEN RAISE EXCEPTION 'Sem acesso ao veículo %.', v.placa; END IF;

  IF it.abastecimento_id IS NOT NULL THEN
    SELECT * INTO a FROM frota_abastecimentos WHERE id = it.abastecimento_id;
    IF FOUND AND a.validado_fornecedor_em IS NOT NULL THEN RAISE EXCEPTION 'O lançamento desta linha já foi validado pela fatura e está travado.'; END IF;
  END IF;

  -- Guarda a linha original do fornecedor na primeira edição.
  UPDATE frota_fatura_posto_itens SET
    diferencas = coalesce(diferencas, '{}'::jsonb) || jsonb_build_object(
      'edicao_original', coalesce(diferencas->'edicao_original', jsonb_build_object('placa', it.placa, 'litros', it.litros, 'valor', it.valor, 'preco_unitario', it.preco_unitario)),
      'editado_por', _u, 'editado_em', now(), 'edicao_motivo', _motivo, 'edicao_unidade', _unidade, 'edicao_quantidade', _quantidade),
    placa = v.placa, veiculo_id = v.id, litros = _litros, valor = round(_valor, 2),
    preco_unitario = CASE WHEN _litros > 0 THEN round(_valor / _litros, 3) ELSE preco_unitario END
  WHERE id = _item;

  IF it.abastecimento_id IS NOT NULL AND a.id IS NOT NULL THEN
    -- Litros e R$ pelo ajuste auditado (fica no histórico, com os valores antigos).
    IF round(a.litros, 3) IS DISTINCT FROM _litros OR round(a.valor_total, 2) IS DISTINCT FROM round(_valor, 2) THEN
      nid := public.abastecimento_aplicar_ajuste_interno(a.id, _litros, round(_valor, 2), NULL, false, 'fatura_posto',
        'Edição da linha da fatura: ' || _motivo, 'alta', false, _u);
    END IF;
    IF public.placa_norm(a.placa) IS DISTINCT FROM _pn OR a.veiculo_id IS DISTINCT FROM v.id THEN
      BEGIN
        UPDATE frota_abastecimentos SET placa = v.placa, veiculo_id = v.id, filial_id = coalesce(v.filial_id, filial_id) WHERE id = a.id;
      EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'Com essa placa o lançamento ficaria igual a outro já existente.';
      END;
      IF nid IS NOT NULL THEN
        UPDATE frota_abastecimento_ajustes SET dados_originais = coalesce(dados_originais, '{}'::jsonb) || jsonb_build_object('placa_orig', a.placa, 'placa_nova', v.placa) WHERE id = nid;
      ELSE
        INSERT INTO frota_abastecimento_ajustes (abastecimento_id, origem, origem_id, filial_id, placa, data, litros_orig, valor_orig, combustivel_orig,
          litros_novo, valor_novo, combustivel_novo, excluido, dados_originais, regra, motivo, confianca, automatica, status, criado_por)
        VALUES (a.id, a.origem, a.origem_id, a.filial_id, v.placa, a.data, a.litros, a.valor_total, a.combustivel,
          a.litros, a.valor_total, a.combustivel, false, jsonb_build_object('placa_orig', a.placa, 'placa_nova', v.placa), 'fatura_posto',
          'Edição da linha da fatura (placa): ' || _motivo, 'alta', false, 'aplicada', _u);
      END IF;
      IF coalesce(a.km, 0) > 0 AND public.ehcombustivel_sql_ok(a.combustivel) THEN
        BEGIN _km_st := public.subir_km_veiculo(v.id, a.km, 'fatura_posto'); EXCEPTION WHEN others THEN NULL; END;
      END IF;
    END IF;
    UPDATE frota_fatura_posto_itens SET situacao = 'confere' WHERE id = _item;
    RETURN jsonb_build_object('acao', 'corrigido', 'abastecimento_id', a.id, 'litros', _litros, 'km', _km_st);
  END IF;

  -- Sem lançamento: cria (ou liga a um idêntico) com a linha já corrigida.
  _lanc := public.abastecimento_lancar_pela_fatura(ARRAY[_item]);
  RETURN jsonb_build_object('acao', 'lancado', 'litros', _litros) || _lanc;
END $$;

REVOKE ALL ON FUNCTION public.abastecimento_editar_linha_fatura(uuid, text, numeric, text, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.abastecimento_editar_linha_fatura(uuid, text, numeric, text, numeric, text) TO authenticated;