ALTER TABLE public.manut_planos ADD COLUMN IF NOT EXISTS fonte text;
ALTER TABLE public.manut_planos ADD COLUMN IF NOT EXISTS observacoes text;
COMMENT ON COLUMN public.manut_planos.fonte IS 'Nome do arquivo de origem do plano';
COMMENT ON COLUMN public.manut_planos.observacoes IS 'Aplicabilidade, divergencias e pendencias tecnicas do plano';