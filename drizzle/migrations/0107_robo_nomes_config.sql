CREATE TABLE public.robo_nomes_config (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  ativo boolean NOT NULL DEFAULT true,
  nota_minima numeric NOT NULL DEFAULT 1.0,
  folga_minima numeric NOT NULL DEFAULT 0.15,
  usar_placa boolean NOT NULL DEFAULT true,
  intervalo_min int NOT NULL DEFAULT 30,
  updated_by uuid DEFAULT auth.uid(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.robo_nomes_config TO authenticated;
GRANT ALL ON public.robo_nomes_config TO service_role;
ALTER TABLE public.robo_nomes_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "equipe interna le" ON public.robo_nomes_config FOR SELECT TO authenticated USING (public.sgg_pode(auth.uid()));
CREATE POLICY "admin e gerente geral editam" ON public.robo_nomes_config FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'gerente_geral'))
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'gerente_geral'));
CREATE OR REPLACE FUNCTION public.tg_robo_nomes_config() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.nota_minima < 0.7 OR NEW.nota_minima > 1.3 THEN RAISE EXCEPTION 'Nota mínima deve ficar entre 0,70 e 1,30.'; END IF;
  IF NEW.folga_minima < 0 OR NEW.folga_minima > 1 THEN RAISE EXCEPTION 'Folga mínima deve ficar entre 0 e 1.'; END IF;
  IF NEW.intervalo_min < 5 THEN RAISE EXCEPTION 'Intervalo mínimo é de 5 minutos.'; END IF;
  NEW.updated_by := auth.uid(); NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER b_valida BEFORE UPDATE ON public.robo_nomes_config FOR EACH ROW EXECUTE FUNCTION public.tg_robo_nomes_config();
INSERT INTO public.robo_nomes_config (id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.nome_curto(_nome text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  WITH p AS (
    SELECT array_agg(w ORDER BY o) a FROM (
      SELECT initcap(w) w, o FROM unnest(regexp_split_to_array(lower(btrim(regexp_replace(coalesce(_nome,''), '\s+', ' ', 'g'))), ' ')) WITH ORDINALITY t(w, o)
      WHERE w <> '' AND w NOT IN ('de','da','do','das','dos','e')) x)
  SELECT CASE
    WHEN a IS NULL THEN NULL
    WHEN array_length(a,1) <= 2 THEN array_to_string(a, ' ')
    WHEN lower(a[array_length(a,1)]) IN ('junior','júnior','jr','filho','neto','sobrinho','segundo') THEN a[1] || ' ' || a[array_length(a,1)-1] || ' ' || a[array_length(a,1)]
    ELSE a[1] || ' ' || a[array_length(a,1)] END FROM p
$$;
ALTER TABLE public.sgg_colaboradores ADD COLUMN IF NOT EXISTS nome_curto text GENERATED ALWAYS AS (public.nome_curto(nome)) STORED;