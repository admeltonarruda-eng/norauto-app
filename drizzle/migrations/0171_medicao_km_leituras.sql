CREATE TABLE public.measurement_km_leituras (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  measurement_id uuid NOT NULL REFERENCES public.measurements(id) ON DELETE CASCADE,
  qqp_item_id uuid NOT NULL REFERENCES public.qqp_items(id),
  contract_id uuid NOT NULL,
  veiculo_id uuid,
  placa text NOT NULL,
  competencia text,
  periodo_inicio date NOT NULL,
  periodo_fim date NOT NULL,
  modo text NOT NULL CHECK (modo IN ('mensal','global')),
  km_abastecimento integer,
  km_os integer,
  km_locacao integer,
  km_anterior integer,
  km_maior integer,
  fonte_maior text,
  km_rodado integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX measurement_km_leituras_med ON public.measurement_km_leituras(measurement_id);
GRANT SELECT ON public.measurement_km_leituras TO authenticated;
GRANT ALL ON public.measurement_km_leituras TO service_role;
ALTER TABLE public.measurement_km_leituras ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Leituras de km visíveis a quem acessa o contrato" ON public.measurement_km_leituras FOR SELECT TO authenticated
  USING (public.contrato_na_filial(auth.uid(), contract_id));