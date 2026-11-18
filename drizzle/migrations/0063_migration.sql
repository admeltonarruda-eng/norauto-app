ALTER TABLE public.sgg_acoes
  ADD COLUMN IF NOT EXISTS prioridade text,
  ADD COLUMN IF NOT EXISTS categoria text,
  ADD COLUMN IF NOT EXISTS referencia text,
  ADD COLUMN IF NOT EXISTS origem text,
  ADD COLUMN IF NOT EXISTS prazo_sugerido boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.sgg_acoes_valida_prioridade()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.prioridade IS NOT NULL AND NEW.prioridade NOT IN ('alta','media','baixa') THEN
    RAISE EXCEPTION 'Prioridade inválida: %', NEW.prioridade;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS sgg_acoes_prioridade ON public.sgg_acoes;
CREATE TRIGGER sgg_acoes_prioridade BEFORE INSERT OR UPDATE ON public.sgg_acoes
FOR EACH ROW EXECUTE FUNCTION public.sgg_acoes_valida_prioridade();