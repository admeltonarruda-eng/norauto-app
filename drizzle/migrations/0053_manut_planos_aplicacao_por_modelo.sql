ALTER TABLE public.manut_planos ADD COLUMN IF NOT EXISTS grupos text[];
ALTER TABLE public.manut_planos ADD COLUMN IF NOT EXISTS modelos text[];
COMMENT ON COLUMN public.manut_planos.grupos IS 'Tipos de veículo a que o plano se aplica (leve, van, micro, onibus, moto); NULL = todos. O tipo vem do modelo do veículo (regra em manutencao.grupoVeiculo).';
COMMENT ON COLUMN public.manut_planos.modelos IS 'Palavras do modelo/montadora exigidas (ex.: IVECO); NULL = qualquer modelo do tipo.';
ALTER TABLE public.manut_planos DROP CONSTRAINT IF EXISTS manut_planos_grupos_validos;
ALTER TABLE public.manut_planos ADD CONSTRAINT manut_planos_grupos_validos CHECK (grupos IS NULL OR grupos <@ ARRAY['leve','van','micro','onibus','moto']::text[]);