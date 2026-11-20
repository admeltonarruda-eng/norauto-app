CREATE TABLE public.fin_export_confirmacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  confirmado_em timestamptz NOT NULL DEFAULT now(),
  relatorio text NOT NULL,
  empresa text,
  notas_sem_valor integer NOT NULL DEFAULT 0,
  indicadores text[] NOT NULL DEFAULT '{}',
  notas jsonb NOT NULL DEFAULT '[]'::jsonb
);
GRANT SELECT, INSERT ON public.fin_export_confirmacoes TO authenticated;
GRANT ALL ON public.fin_export_confirmacoes TO service_role;
ALTER TABLE public.fin_export_confirmacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "registra a propria confirmacao" ON public.fin_export_confirmacoes FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND confirmado_em > now() - interval '1 minute');
CREATE POLICY "ve propria ou admin/gerente geral" ON public.fin_export_confirmacoes FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'gerente_geral'));
CREATE INDEX fin_export_confirmacoes_em ON public.fin_export_confirmacoes (confirmado_em DESC);