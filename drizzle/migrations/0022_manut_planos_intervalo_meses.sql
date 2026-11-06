ALTER TABLE public.manut_planos ADD COLUMN intervalo_meses int;
ALTER TABLE public.manut_planos ALTER COLUMN intervalo_km DROP NOT NULL;
ALTER TABLE public.manut_planos DROP CONSTRAINT manut_planos_intervalo_km_check;
ALTER TABLE public.manut_planos ADD CONSTRAINT manut_planos_intervalo_km_check CHECK (intervalo_km IS NULL OR intervalo_km > 0);
ALTER TABLE public.manut_planos ADD CONSTRAINT manut_planos_intervalo_meses_check CHECK (intervalo_meses IS NULL OR intervalo_meses > 0);
ALTER TABLE public.manut_planos ADD CONSTRAINT manut_planos_algum_intervalo_check CHECK (intervalo_km IS NOT NULL OR intervalo_meses IS NOT NULL);
ALTER TABLE public.manut_veiculos ADD COLUMN data_entrada date;
COMMENT ON COLUMN public.manut_planos.intervalo_meses IS 'Intervalo em meses (ex.: 6 ou 12). Com intervalo_km preenchido, vence o que ocorrer primeiro.';
COMMENT ON COLUMN public.manut_veiculos.data_entrada IS 'Data de entrada na frota; base do cálculo por tempo quando o plano nunca foi executado.';