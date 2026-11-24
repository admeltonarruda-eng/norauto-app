CREATE OR REPLACE FUNCTION public.abastecimento_lancar_pela_fatura(_itens uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  _u uuid := auth.uid(); it record; f record; v record; _placa text; _ab uuid; _prod text; _km_st text;
  v_ins int := 0; v_lig int := 0; v_comp int := 0; ex record; v_ign int := 0; v_susp int := 0;
BEGIN
  IF _u IS NULL OR NOT public.sgg_pode(_u) THEN RAISE EXCEPTION 'Sem permissão para lançar abastecimentos pela fatura.'; END IF;
  IF _itens IS NULL OR array_length(_itens, 1) IS NULL THEN RAISE EXCEPTION 'Nenhuma linha escolhida.'; END IF;
  IF array_length(_itens, 1) > 500 THEN RAISE EXCEPTION 'Máximo de 500 linhas por vez.'; END IF;

  FOR it IN SELECT * FROM frota_fatura_posto_itens WHERE id = ANY(_itens) ORDER BY data, km NULLS LAST, linha LOOP
    IF it.abastecimento_id IS NOT NULL OR it.data IS NULL OR coalesce(it.litros, 0) <= 0 OR it.placa IS NULL THEN v_ign := v_ign + 1; CONTINUE; END IF;
    IF EXISTS (SELECT 1 FROM frota_fatura_aprovacoes WHERE fatura_id = it.fatura_id) THEN RAISE EXCEPTION 'Fatura já assinada: não é possível lançar.'; END IF;
    SELECT * INTO f FROM frota_faturas_posto WHERE id = it.fatura_id;
    _placa := coalesce((SELECT placa_correta FROM frota_placa_correcoes WHERE placa_origem = public.placa_norm(it.placa) AND NOT rejeitada LIMIT 1), public.placa_norm(it.placa));
    SELECT id, placa, filial_id INTO v FROM manut_veiculos WHERE public.placa_norm(placa) = _placa LIMIT 1;
    IF v.id IS NULL THEN v_ign := v_ign + 1; CONTINUE; END IF;
    IF NOT (public.ve_tudo(_u) OR public.filial_visivel(_u, v.filial_id)) THEN RAISE EXCEPTION 'Sem acesso ao veículo %.', v.placa; END IF;
    _prod := coalesce(public.produto_padrao_sql(it.produto, it.produto), it.categoria, it.produto);

    -- Mesmo abastecimento já lançado por outra fonte: só liga, nunca duplica.
    SELECT a.id INTO _ab FROM frota_abastecimentos a
     WHERE public.placa_norm(a.placa) = _placa AND a.data = it.data
       AND round(a.litros, 2) = round(it.litros, 2) AND round(a.valor_total, 2) = round(coalesce(it.valor, 0), 2) LIMIT 1;
    IF _ab IS NULL THEN
      INSERT INTO frota_abastecimentos (veiculo_id, placa, data, litros, valor_total, km, combustivel, posto, posto_id, motorista,
        origem, origem_id, nf_numero, filial_id, fatura_id, lancado_por)
      VALUES (v.id, v.placa, it.data, it.litros, coalesce(it.valor, 0), NULLIF(it.km, 0), _prod,
        coalesce((SELECT nome FROM frota_postos WHERE id = f.posto_id), f.emitente_nome), f.posto_id, it.motorista,
        'fatura_posto', 'ITEM|' || it.id::text, it.cupom, coalesce(v.filial_id, it.filial_id), it.fatura_id, _u)
      ON CONFLICT DO NOTHING RETURNING id INTO _ab;
      IF _ab IS NULL THEN v_ign := v_ign + 1; CONTINUE; END IF;
      v_ins := v_ins + 1;
      IF it.km IS NOT NULL AND it.km > 0 AND public.ehcombustivel_sql_ok(_prod) THEN
        _km_st := public.subir_km_veiculo(v.id, it.km, 'fatura_posto');
        IF _km_st LIKE 'suspeito%' THEN v_susp := v_susp + 1; END IF;
      END IF;
    ELSE
      v_lig := v_lig + 1;
      -- Completa só o que falta no lançamento existente (litros e R$ já são iguais); nunca troca um dado já preenchido.
      SELECT * INTO ex FROM frota_abastecimentos WHERE id = _ab;
      IF ex.validado_fornecedor_em IS NULL AND (
           (coalesce(ex.km, 0) <= 0 AND coalesce(it.km, 0) > 0)
        OR (ex.veiculo_id IS NULL)
        OR (_prod IS NOT NULL AND (ex.combustivel IS NULL OR public.produto_padrao_sql(ex.combustivel, ex.combustivel) IS NULL))
        OR (nullif(trim(ex.motorista), '') IS NULL AND nullif(trim(it.motorista), '') IS NOT NULL)
        OR (nullif(trim(ex.nf_numero), '') IS NULL AND nullif(trim(it.cupom), '') IS NOT NULL)
        OR (ex.posto_id IS NULL AND f.posto_id IS NOT NULL)) THEN
        UPDATE frota_abastecimentos SET
          km = CASE WHEN coalesce(km, 0) <= 0 AND coalesce(it.km, 0) > 0 THEN it.km ELSE km END,
          veiculo_id = coalesce(veiculo_id, v.id),
          combustivel = CASE WHEN _prod IS NOT NULL AND (combustivel IS NULL OR public.produto_padrao_sql(combustivel, combustivel) IS NULL) THEN _prod ELSE combustivel END,
          motorista = coalesce(nullif(trim(motorista), ''), nullif(trim(it.motorista), '')),
          nf_numero = coalesce(nullif(trim(nf_numero), ''), nullif(trim(it.cupom), '')),
          posto_id = coalesce(posto_id, f.posto_id)
        WHERE id = _ab;
        v_comp := v_comp + 1;
        IF coalesce(ex.km, 0) <= 0 AND coalesce(it.km, 0) > 0 AND public.ehcombustivel_sql_ok(_prod) THEN
          _km_st := public.subir_km_veiculo(v.id, it.km, 'fatura_posto');
          IF _km_st LIKE 'suspeito%' THEN v_susp := v_susp + 1; END IF;
        END IF;
      END IF;
    END IF;
    UPDATE frota_fatura_posto_itens SET abastecimento_id = _ab, veiculo_id = v.id, situacao = 'confere' WHERE id = it.id;
  END LOOP;
  RETURN jsonb_build_object('inseridos', v_ins, 'ligados', v_lig, 'completados', v_comp, 'ignorados', v_ign, 'km_suspeito', v_susp);
END $$;