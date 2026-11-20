CREATE TABLE public.app_erros (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid DEFAULT auth.uid(),
  area text,
  caminho text,
  mensagem text,
  detalhe text,
  navegador text
);
GRANT INSERT ON public.app_erros TO authenticated;
GRANT SELECT ON public.app_erros TO authenticated;
GRANT ALL ON public.app_erros TO service_role;
ALTER TABLE public.app_erros ENABLE ROW LEVEL SECURITY;
CREATE POLICY "usuario registra o proprio erro" ON public.app_erros FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND length(coalesce(detalhe,'')) <= 20000 AND length(coalesce(mensagem,'')) <= 2000);
CREATE POLICY "admin le os erros" ON public.app_erros FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
CREATE INDEX app_erros_created_idx ON public.app_erros (created_at DESC);