ALTER TABLE public.manut_veiculos
  ADD COLUMN IF NOT EXISTS valor_compra numeric(14,2),
  ADD COLUMN IF NOT EXISTS valor_fipe numeric(14,2),
  ADD COLUMN IF NOT EXISTS data_compra date;
COMMENT ON COLUMN public.manut_veiculos.valor_compra IS 'Valor de compra da base de frota (custo de capital/depreciação)';

CREATE TABLE public.frota_abastecimentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  veiculo_id uuid REFERENCES public.manut_veiculos(id) ON DELETE SET NULL,
  placa text NOT NULL,
  data date NOT NULL,
  litros numeric(10,2) NOT NULL CHECK (litros > 0),
  valor_total numeric(12,2) NOT NULL DEFAULT 0 CHECK (valor_total >= 0),
  km integer,
  combustivel text,
  posto text,
  origem text NOT NULL DEFAULT 'manual',
  origem_id text,
  filial_id uuid REFERENCES public.filiais(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (origem, origem_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.frota_abastecimentos TO authenticated;
GRANT ALL ON public.frota_abastecimentos TO service_role;
ALTER TABLE public.frota_abastecimentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY frota_abastecimentos_filial ON public.frota_abastecimentos FOR ALL TO authenticated
  USING (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id))
  WITH CHECK (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id));
CREATE INDEX frota_abastecimentos_veiculo ON public.frota_abastecimentos(veiculo_id, data);