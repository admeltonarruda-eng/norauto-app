ALTER TABLE public.sgg_documentos ADD COLUMN IF NOT EXISTS aso_tipo text, ADD COLUMN IF NOT EXISTS restricoes text;
ALTER TABLE public.sgg_documentos ADD CONSTRAINT sgg_documentos_aso_tipo_chk CHECK (aso_tipo IS NULL OR aso_tipo IN ('admissional','periodico','retorno','mudanca_funcao','demissional'));
ALTER TABLE public.sgg_colaboradores ADD COLUMN IF NOT EXISTS foto_path text;