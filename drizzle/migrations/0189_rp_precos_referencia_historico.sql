ALTER TABLE public.rp_precos_referencia ADD COLUMN IF NOT EXISTS bandeira text;
ALTER TABLE public.rp_precos_referencia ADD COLUMN IF NOT EXISTS preco_mad numeric;
ALTER TABLE public.rp_precos_referencia ADD COLUMN IF NOT EXISTS janela_dias integer;
CREATE UNIQUE INDEX IF NOT EXISTS rp_precos_referencia_dia_unico ON public.rp_precos_referencia
  (produto, escopo, COALESCE(uf,''), COALESCE(cidade,''), COALESCE(bandeira,''), COALESCE(posto_id,'00000000-0000-0000-0000-000000000000'::uuid), data_referencia, fonte);