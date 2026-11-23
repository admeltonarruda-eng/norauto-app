CREATE TABLE public.robo_cupom_rodadas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  iniciado_em timestamptz NOT NULL DEFAULT now(),
  duracao_ms integer NOT NULL DEFAULT 0,
  na_fila integer NOT NULL DEFAULT 0,
  processados integer NOT NULL DEFAULT 0,
  lidos integer NOT NULL DEFAULT 0,
  confere integer NOT NULL DEFAULT 0,
  divergentes integer NOT NULL DEFAULT 0,
  corrigidos integer NOT NULL DEFAULT 0,
  ilegiveis integer NOT NULL DEFAULT 0,
  falhas integer NOT NULL DEFAULT 0,
  status text NOT NULL,
  motivo text
);
CREATE INDEX robo_cupom_rodadas_inicio ON public.robo_cupom_rodadas (iniciado_em DESC);
GRANT SELECT ON public.robo_cupom_rodadas TO authenticated;
GRANT ALL ON public.robo_cupom_rodadas TO service_role;
ALTER TABLE public.robo_cupom_rodadas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin ve rodadas cupom" ON public.robo_cupom_rodadas FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'gerente_geral'));