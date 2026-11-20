CREATE TABLE public.guia_treinamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  guia text NOT NULL,
  versao int NOT NULL DEFAULT 1,
  concluido_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, guia, versao)
);
GRANT SELECT, INSERT ON public.guia_treinamentos TO authenticated;
GRANT ALL ON public.guia_treinamentos TO service_role;
ALTER TABLE public.guia_treinamentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "registra o proprio treinamento" ON public.guia_treinamentos FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND length(guia) <= 80);
CREATE POLICY "ve o proprio ou admin/gerente geral ve todos" ON public.guia_treinamentos FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'gerente_geral'));