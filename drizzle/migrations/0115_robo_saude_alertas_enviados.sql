CREATE TABLE public.robo_saude_alertas_enviados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  feature_id uuid NOT NULL REFERENCES public.robo_feature_registry(id) ON DELETE CASCADE,
  dia date NOT NULL,
  motivo text NOT NULL CHECK (motivo IN ('vermelha','queda')),
  score numeric NOT NULL,
  media numeric,
  canal text NOT NULL DEFAULT 'sino',
  destinatarios integer NOT NULL DEFAULT 0,
  enviado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (feature_id, dia, motivo, canal)
);
GRANT SELECT ON public.robo_saude_alertas_enviados TO authenticated;
GRANT ALL ON public.robo_saude_alertas_enviados TO service_role;
ALTER TABLE public.robo_saude_alertas_enviados ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins leem alertas enviados" ON public.robo_saude_alertas_enviados FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));