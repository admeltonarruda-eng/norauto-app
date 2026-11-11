-- Evaluate the per-user access checks once per query instead of once per row.
-- Semantics are unchanged: filial_visivel(u, f) = ve_tudo(u) OR (f IS NOT NULL AND f IN filiais_efetivas(u)).
DO $$
DECLARE r record; q text; w text; stmt text;
  fv constant text := 'filial_visivel\(auth\.uid\(\), ([a-z_\.]+)\)';
  fv_new constant text := '((SELECT public.ve_tudo(auth.uid())) OR (\1 IS NOT NULL AND \1 IN (SELECT public.filiais_efetivas(auth.uid()))))';
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname, qual, with_check FROM pg_policies
    WHERE schemaname = 'public'
      AND (coalesce(qual,'') ~ 'filial_visivel\(auth\.uid\(\)|sgg_pode\(auth\.uid\(\)\)'
        OR coalesce(with_check,'') ~ 'filial_visivel\(auth\.uid\(\)|sgg_pode\(auth\.uid\(\)\)')
  LOOP
    q := r.qual; w := r.with_check;
    IF q IS NOT NULL THEN
      q := regexp_replace(q, fv, fv_new, 'g');
      q := regexp_replace(q, '(?<!SELECT public\.)sgg_pode\(auth\.uid\(\)\)', '(SELECT public.sgg_pode(auth.uid()))', 'g');
    END IF;
    IF w IS NOT NULL THEN
      w := regexp_replace(w, fv, fv_new, 'g');
      w := regexp_replace(w, '(?<!SELECT public\.)sgg_pode\(auth\.uid\(\)\)', '(SELECT public.sgg_pode(auth.uid()))', 'g');
    END IF;
    stmt := format('ALTER POLICY %I ON %I.%I', r.policyname, r.schemaname, r.tablename);
    IF q IS NOT NULL THEN stmt := stmt || format(' USING (%s)', q); END IF;
    IF w IS NOT NULL THEN stmt := stmt || format(' WITH CHECK (%s)', w); END IF;
    EXECUTE stmt;
  END LOOP;
END $$;

-- Speed up the access lookups used by those checks.
CREATE INDEX IF NOT EXISTS idx_frota_abastecimentos_filial ON public.frota_abastecimentos (filial_id);
CREATE INDEX IF NOT EXISTS idx_frota_abastecimentos_placa_data ON public.frota_abastecimentos (placa, data);
CREATE INDEX IF NOT EXISTS idx_manut_veiculos_filial ON public.manut_veiculos (filial_id);
CREATE INDEX IF NOT EXISTS idx_filial_acessos_user ON public.filial_acessos (user_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_user ON public.user_roles (user_id);