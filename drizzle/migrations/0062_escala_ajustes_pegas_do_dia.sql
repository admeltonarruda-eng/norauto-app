ALTER TABLE public.escala_ajustes ADD COLUMN IF NOT EXISTS horarios jsonb;
COMMENT ON COLUMN public.escala_ajustes.horarios IS 'Pegas (entrada/saída) só deste dia; null = pegas da escala';
ALTER TABLE public.escala_ajustes DROP CONSTRAINT IF EXISTS escala_ajustes_tipo_check;
ALTER TABLE public.escala_ajustes ADD CONSTRAINT escala_ajustes_tipo_check CHECK (tipo = ANY (ARRAY['folga','trabalho','ferias','afastamento','treinamento','horario']));