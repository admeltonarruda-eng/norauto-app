DROP POLICY IF EXISTS "flags: todos leem" ON public.feature_flags;
CREATE POLICY "flags: ti ou solicitante leem" ON public.feature_flags FOR SELECT TO authenticated
  USING (public.ticket_eh_ti() OR solicitante_id = auth.uid());

CREATE OR REPLACE FUNCTION public.flag_ligada(_chave text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((
    SELECT CASE WHEN f.desligada THEN false
                WHEN f.liberar_todos_em <= now() THEN true
                ELSE f.solicitante_id = auth.uid() END
    FROM public.feature_flags f WHERE f.chave = _chave
  ), true);
$$;
REVOKE EXECUTE ON FUNCTION public.flag_ligada(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.flag_ligada(text) TO authenticated;