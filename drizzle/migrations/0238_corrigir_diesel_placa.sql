CREATE OR REPLACE FUNCTION public.abastecimento_definir_diesel_placa(_placa text, _produto text, _motivo text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; n integer := 0;
BEGIN
  IF _produto NOT IN ('DIESEL S10','DIESEL S500') THEN RAISE EXCEPTION 'Escolha Diesel S10 ou Diesel S500.'; END IF;
  FOR r IN SELECT id, filial_id, combustivel FROM frota_abastecimentos
           WHERE placa = upper(regexp_replace(_placa,'[^A-Za-z0-9]','','g')) AND validado_fornecedor_em IS NULL
             AND public.produto_padrao_sql(combustivel, NULL) IS NULL AND upper(combustivel) ~ 'DIESEL' AND upper(combustivel) !~ 'ARLA' LOOP
    IF NOT public.abastecimento_pode_ajustar(auth.uid(), r.filial_id) THEN RAISE EXCEPTION 'Sem permissão para esta filial.'; END IF;
    PERFORM public.abastecimento_aplicar_ajuste_interno(r.id, NULL, NULL, _produto, false, 'produto_padrao',
      'Validado por pessoa: "' || r.combustivel || '" → ' || _produto || '. ' || coalesce(_motivo,''), 'alta', false, auth.uid());
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;