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
  FROM (SELECT translate(upper(coalesce(_p,'')),'ÁÀÂÃÉÊÍÓÔÕÚÇ','AAAAEEIOOOUC') s,
               upper(coalesce(_fatura,'')) f) x
$$;