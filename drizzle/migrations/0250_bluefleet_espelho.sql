CREATE TABLE public.bluefleet_registros (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('titulo','fatura','veiculo','contrato_item','solicitacao')),
  externo_id text NOT NULL,
  placa text,
  descricao text,
  entidade text,
  valor numeric,
  data_ref date,
  situacao text,
  realizado boolean,
  dados jsonb NOT NULL DEFAULT '{}'::jsonb,
  primeira_vez_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tipo, externo_id)
);
CREATE INDEX bluefleet_registros_tipo_data ON public.bluefleet_registros (tipo, data_ref);
CREATE INDEX bluefleet_registros_placa ON public.bluefleet_registros (placa);
GRANT SELECT ON public.bluefleet_registros TO authenticated;
GRANT ALL ON public.bluefleet_registros TO service_role;
ALTER TABLE public.bluefleet_registros ENABLE ROW LEVEL SECURITY;
CREATE POLICY "bluefleet_leitura_gestao" ON public.bluefleet_registros FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'gerente_geral'));
COMMENT ON TABLE public.bluefleet_registros IS 'Espelho somente leitura da API Blue Fleet; gravado só pelo robô bluefleet-sync (service role).';