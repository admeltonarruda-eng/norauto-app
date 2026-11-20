CREATE TABLE public.tabela_visoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  autor_nome text,
  tabela text NOT NULL,
  nome text NOT NULL CHECK (length(trim(nome)) BETWEEN 1 AND 80),
  estado jsonb NOT NULL DEFAULT '{}'::jsonb,
  compartilhada boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, tabela, nome)
);
CREATE INDEX tabela_visoes_tabela_idx ON public.tabela_visoes (tabela);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tabela_visoes TO authenticated;
GRANT ALL ON public.tabela_visoes TO service_role;
ALTER TABLE public.tabela_visoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ver proprias ou compartilhadas" ON public.tabela_visoes FOR SELECT TO authenticated USING (user_id = auth.uid() OR compartilhada);
CREATE POLICY "criar proprias" ON public.tabela_visoes FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "editar proprias" ON public.tabela_visoes FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "apagar proprias" ON public.tabela_visoes FOR DELETE TO authenticated USING (user_id = auth.uid());