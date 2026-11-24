CREATE OR REPLACE FUNCTION public.abastecimento_lancar_pela_fatura(_itens uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  _u uuid := auth.uid(); it record; f record; v record; _placa text; _ab uuid; _prod text; _km_st text;
  v_ins int := 0; v_lig int := 0; v_ign int := 0; v_susp int := 0;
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
    END IF;
    UPDATE frota_fatura_posto_itens SET abastecimento_id = _ab, veiculo_id = v.id, situacao = 'confere' WHERE id = it.id;
  END LOOP;
  RETURN jsonb_build_object('inseridos', v_ins, 'ligados', v_lig, 'ignorados', v_ign, 'km_suspeito', v_susp);
END $$;

CREATE OR REPLACE FUNCTION public.ehcombustivel_sql_ok(_p text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$ SELECT coalesce(_p, '') IN ('DIESEL S10','DIESEL S500','GASOLINA','ÁLCOOL') OR upper(coalesce(_p,'')) ~ 'DIESEL|GASOLINA|ETANOL|ALCOOL' $$;

REVOKE ALL ON FUNCTION public.abastecimento_lancar_pela_fatura(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.abastecimento_lancar_pela_fatura(uuid[]) TO authenticated;