CREATE TABLE public.frota_locacao_km_leituras (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  placa text NOT NULL,
  veiculo_id uuid,
  filial_id uuid NOT NULL,
  data_leitura date NOT NULL,
  competencia text NOT NULL,
  km integer NOT NULL CHECK (km > 0),
  arquivo_nome text NOT NULL,
  data_relatorio date,
  registrado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (placa, data_leitura, km)
);
CREATE INDEX frota_locacao_km_leituras_placa ON public.frota_locacao_km_leituras(placa, data_leitura);
GRANT SELECT, INSERT ON public.frota_locacao_km_leituras TO authenticated;
GRANT ALL ON public.frota_locacao_km_leituras TO service_role;
ALTER TABLE public.frota_locacao_km_leituras ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ver leituras de km da locação da filial" ON public.frota_locacao_km_leituras FOR SELECT TO authenticated
  USING (public.filial_visivel(auth.uid(), filial_id));
CREATE POLICY "Registrar leituras de km da locação na filial" ON public.frota_locacao_km_leituras FOR INSERT TO authenticated
  WITH CHECK (filial_id IN (SELECT public.filiais_permitidas(auth.uid())) AND registrado_por = auth.uid());