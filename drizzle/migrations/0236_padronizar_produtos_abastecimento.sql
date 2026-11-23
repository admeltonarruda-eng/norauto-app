CREATE OR REPLACE FUNCTION public.produto_padrao_sql(_p text, _fatura text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE
    WHEN s IS NULL OR s = '' THEN NULL
    WHEN s ~ 'ARLA|\mALA\M' AND s ~ 'DIESEL' THEN NULL
    WHEN s ~ 'ARLA|\mALA\M' THEN 'ARLA 32'
    WHEN s ~ 'ELETRIC|KWH' THEN 'ELÉTRICO'
    WHEN s ~ 'ADITIVO|DULUB|ATF|15W|TURBO|OLEO LUB|LUBRIF|BOMBONA|CAROTE|BOCAL' AND s !~ 'DIESEL|GASOLINA' THEN 'ÓLEOS E ADITIVOS'
    WHEN s ~ 'S\s*-?\s*500' THEN 'DIESEL S500'
    WHEN s ~ 'S\s*-?\s*10\M' THEN 'DIESEL S10'
    WHEN s ~ 'DIESEL' THEN CASE WHEN f ~ 'S\s*-?\s*500' THEN 'DIESEL S500' WHEN f ~ 'S\s*-?\s*10\M' THEN 'DIESEL S10' ELSE NULL END
    WHEN s ~ 'GASOLINA' THEN 'GASOLINA'
    WHEN s ~ 'ETANOL|ALCOOL' THEN 'ÁLCOOL'
    ELSE 'ÓLEOS E ADITIVOS' END
  FROM (SELECT upper(translate(coalesce(_p,''),'áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ','aaaaeeiooouc AAAAEEIOOOUC')) s,
               upper(coalesce(_fatura,'')) f) x
$$;

CREATE OR REPLACE FUNCTION public.abastecimento_padronizar_produtos()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; n integer := 0; novo text;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral')) THEN
    RAISE EXCEPTION 'Somente administrador ou gerente geral.'; END IF;
  FOR r IN SELECT a.id, a.combustivel, (SELECT string_agg(i.produto,' ') FROM frota_fatura_posto_itens i WHERE i.abastecimento_id = a.id) fat
           FROM frota_abastecimentos a WHERE a.validado_fornecedor_em IS NULL AND coalesce(trim(a.combustivel),'') <> '' LOOP
    novo := public.produto_padrao_sql(r.combustivel, r.fat);
    CONTINUE WHEN novo IS NULL OR novo = upper(r.combustivel);
    BEGIN
      IF public.abastecimento_aplicar_ajuste_interno(r.id, NULL, NULL, novo, false, 'produto_padrao',
        'Nome padronizado: "' || r.combustivel || '" → ' || novo || CASE WHEN r.fat IS NOT NULL THEN ' (fatura: ' || r.fat || ')' ELSE '' END,
        'alta', true, auth.uid()) IS NOT NULL THEN n := n + 1; END IF;
    EXCEPTION WHEN OTHERS THEN NULL; END;
  END LOOP;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.abastecimento_definir_diesel_placa(_placa text, _produto text, _motivo text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; n integer := 0;
BEGIN
  IF _produto NOT IN ('DIESEL S10','DIESEL S500') THEN RAISE EXCEPTION 'Escolha Diesel S10 ou Diesel S500.'; END IF;
  FOR r IN SELECT id, filial_id, combustivel FROM frota_abastecimentos
           WHERE placa_norm = upper(regexp_replace(_placa,'[^A-Za-z0-9]','','g')) AND validado_fornecedor_em IS NULL
             AND public.produto_padrao_sql(combustivel, NULL) IS NULL AND upper(combustivel) ~ 'DIESEL' AND upper(combustivel) !~ 'ARLA' LOOP
    IF NOT public.abastecimento_pode_ajustar(auth.uid(), r.filial_id) THEN RAISE EXCEPTION 'Sem permissão para esta filial.'; END IF;
    PERFORM public.abastecimento_aplicar_ajuste_interno(r.id, NULL, NULL, _produto, false, 'produto_padrao',
      'Validado por pessoa: "' || r.combustivel || '" → ' || _produto || '. ' || coalesce(_motivo,''), 'alta', false, auth.uid());
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION public.abastecimento_padronizar_produtos() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.abastecimento_definir_diesel_placa(text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.abastecimento_padronizar_produtos() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.abastecimento_definir_diesel_placa(text,text,text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.produto_padrao_sql(text,text) TO authenticated, service_role;