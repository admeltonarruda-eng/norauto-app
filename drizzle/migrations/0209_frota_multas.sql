CREATE TABLE public.frota_multas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  veiculo_id uuid NOT NULL REFERENCES public.manut_veiculos(id) ON DELETE RESTRICT,
  auto_infracao text,
  data_infracao timestamptz NOT NULL,
  local text,
  descricao text,
  valor numeric(12,2),
  pontos integer,
  data_notificacao date,
  prazo_indicacao date,
  condutor_nome text,
  condutor_origem text CHECK (condutor_origem IN ('escala','abastecimento','manual')),
  contract_id uuid,
  situacao text NOT NULL DEFAULT 'aberta' CHECK (situacao IN ('aberta','condutor_indicado','paga','recurso','cancelada')),
  observacoes text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX frota_multas_veiculo_idx ON public.frota_multas(veiculo_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.frota_multas TO authenticated;
GRANT ALL ON public.frota_multas TO service_role;
ALTER TABLE public.frota_multas ENABLE ROW LEVEL SECURITY;
CREATE POLICY frota_multas_acesso ON public.frota_multas FOR ALL TO authenticated
USING ((SELECT sgg_pode(auth.uid())) AND EXISTS (SELECT 1 FROM public.manut_veiculos v WHERE v.id = frota_multas.veiculo_id))
WITH CHECK ((SELECT sgg_pode(auth.uid())) AND EXISTS (SELECT 1 FROM public.manut_veiculos v WHERE v.id = frota_multas.veiculo_id));