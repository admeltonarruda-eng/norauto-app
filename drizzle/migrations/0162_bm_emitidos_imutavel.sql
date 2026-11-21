ALTER TABLE public.bm_emitidos ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'manual' CHECK (origem IN ('manual','robo'));
CREATE UNIQUE INDEX IF NOT EXISTS bm_emitidos_robo_unico ON public.bm_emitidos (measurement_id, padrao_id, hash);
CREATE OR REPLACE FUNCTION public.bm_emitidos_imutavel() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'BM emitido é imutável: emita uma nova versão em vez de alterar ou apagar.';
END $$;
CREATE TRIGGER bm_emitidos_imutavel BEFORE UPDATE OR DELETE ON public.bm_emitidos FOR EACH ROW EXECUTE FUNCTION public.bm_emitidos_imutavel();
REVOKE EXECUTE ON FUNCTION public.bm_emitidos_imutavel() FROM PUBLIC, anon, authenticated;