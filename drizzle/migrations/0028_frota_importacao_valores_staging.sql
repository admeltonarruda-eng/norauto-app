CREATE TABLE public.frota_import_valores (placa text PRIMARY KEY, valor_compra numeric(14,2), valor_fipe numeric(14,2), data_compra date);
GRANT ALL ON public.frota_import_valores TO service_role;
ALTER TABLE public.frota_import_valores ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.frota_import_valores IS 'Staging da base de frota (valores de compra/FIPE); sem acesso do app';