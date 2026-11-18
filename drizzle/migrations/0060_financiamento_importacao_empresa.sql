ALTER TABLE public.fin_financ_importacoes ADD COLUMN IF NOT EXISTS empresa text REFERENCES public.fin_empresas(codigo);
CREATE INDEX IF NOT EXISTS fin_financ_importacoes_empresa ON public.fin_financ_importacoes (empresa);
UPDATE public.fin_financ_importacoes i SET empresa = f.empresa FROM public.fin_financiamentos f WHERE i.contrato_id = f.id AND i.empresa IS NULL;
UPDATE public.fin_financ_importacoes SET empresa = CASE
    WHEN regexp_replace(coalesce(leitura #>> '{campos,cnpj_emitente,valor}', ''), '\D', '', 'g') LIKE '30181350%' THEN 'LOG'
    WHEN regexp_replace(coalesce(leitura #>> '{campos,cnpj_emitente,valor}', ''), '\D', '', 'g') LIKE '83368837%' THEN 'NRT'
    WHEN arquivo_nome ILIKE '%LOGISTICA%' THEN 'LOG' END
  WHERE empresa IS NULL;