CREATE TABLE public.escalas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  colaborador_id uuid REFERENCES public.sgg_colaboradores(id) ON DELETE SET NULL,
  motorista text NOT NULL,
  funcao text NOT NULL DEFAULT 'Motorista',
  veiculo text,
  placa text,
  rota text,
  tipo text NOT NULL DEFAULT 'turno' CHECK (tipo IN ('adm','turno','eventual')),
  padrao text NOT NULL,
  data_base date NOT NULL,
  folgas_semana integer[] NOT NULL DEFAULT '{}',
  horarios jsonb NOT NULL DEFAULT '[]'::jsonb,
  convencao_coletiva boolean NOT NULL DEFAULT false,
  inicio date,
  fim date,
  ativo boolean NOT NULL DEFAULT true,
  observacoes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX escalas_contract_idx ON public.escalas(contract_id);

CREATE TABLE public.escala_ajustes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escala_id uuid NOT NULL REFERENCES public.escalas(id) ON DELETE CASCADE,
  data date NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('folga','trabalho','ferias','afastamento','treinamento')),
  observacao text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (escala_id, data)
);
CREATE INDEX escala_ajustes_data_idx ON public.escala_ajustes(escala_id, data);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.escalas TO authenticated;
GRANT ALL ON public.escalas TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.escala_ajustes TO authenticated;
GRANT ALL ON public.escala_ajustes TO service_role;

ALTER TABLE public.escalas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.escala_ajustes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "escalas por filial" ON public.escalas FOR ALL TO authenticated
  USING (public.sgg_pode(auth.uid()) AND public.contrato_na_filial(auth.uid(), contract_id))
  WITH CHECK (public.sgg_pode(auth.uid()) AND public.contrato_na_filial(auth.uid(), contract_id));

CREATE POLICY "ajustes da escala visivel" ON public.escala_ajustes FOR ALL TO authenticated
  USING (public.sgg_pode(auth.uid()) AND EXISTS (SELECT 1 FROM public.escalas e WHERE e.id = escala_id))
  WITH CHECK (public.sgg_pode(auth.uid()) AND EXISTS (SELECT 1 FROM public.escalas e WHERE e.id = escala_id));

CREATE TRIGGER escalas_touch BEFORE UPDATE ON public.escalas
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();