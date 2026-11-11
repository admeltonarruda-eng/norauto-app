ALTER TABLE public.manut_planos ADD COLUMN IF NOT EXISTS intervalo_dias integer;
ALTER TABLE public.manut_planos ADD CONSTRAINT manut_planos_intervalo_dias_check CHECK (intervalo_dias IS NULL OR intervalo_dias > 0);
ALTER TABLE public.manut_planos DROP CONSTRAINT IF EXISTS manut_planos_algum_intervalo_check;
ALTER TABLE public.manut_planos ADD CONSTRAINT manut_planos_algum_intervalo_check CHECK (intervalo_km IS NOT NULL OR intervalo_meses IS NOT NULL OR intervalo_dias IS NOT NULL);
COMMENT ON COLUMN public.manut_planos.intervalo_dias IS 'Prazo em dias (ex.: lavagem a cada 30 dias); quando preenchido, o prazo de 6/12 meses do veículo não se aplica a este plano.';

ALTER TABLE public.manut_os ADD COLUMN IF NOT EXISTS categoria text;
ALTER TABLE public.manut_os ADD COLUMN IF NOT EXISTS causa text;
ALTER TABLE public.manut_os ADD COLUMN IF NOT EXISTS prioridade text NOT NULL DEFAULT 'normal';
ALTER TABLE public.manut_os ADD CONSTRAINT manut_os_prioridade_check CHECK (prioridade IN ('baixa','normal','alta','urgente'));
ALTER TABLE public.manut_os ADD COLUMN IF NOT EXISTS proximas jsonb;
COMMENT ON COLUMN public.manut_os.proximas IS 'Próximas preventivas agendadas no encerramento (plano, km e data previstos), registradas na O.S. concluída.';