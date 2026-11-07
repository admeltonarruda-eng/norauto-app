-- Pneus
CREATE TABLE public.frota_pneus (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero_fogo text NOT NULL UNIQUE CHECK (length(btrim(numero_fogo)) BETWEEN 1 AND 30),
  marca text, modelo text, medida text, dot text,
  vida integer NOT NULL DEFAULT 0 CHECK (vida BETWEEN 0 AND 5),
  sulco_inicial numeric(4,1) NOT NULL DEFAULT 16 CHECK (sulco_inicial > 0),
  sulco_atual numeric(4,1) NOT NULL DEFAULT 16 CHECK (sulco_atual >= 0),
  km_acumulado integer NOT NULL DEFAULT 0 CHECK (km_acumulado >= 0),
  custo_total numeric(12,2) NOT NULL DEFAULT 0 CHECK (custo_total >= 0),
  status text NOT NULL DEFAULT 'estoque' CHECK (status IN ('estoque','montado','recapagem','sucata')),
  veiculo_id uuid REFERENCES public.manut_veiculos(id) ON DELETE SET NULL,
  posicao text, km_montagem integer,
  filial_id uuid REFERENCES public.filiais(id) ON DELETE SET NULL,
  data_compra date, observacoes text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.frota_pneus TO authenticated;
GRANT ALL ON public.frota_pneus TO service_role;
ALTER TABLE public.frota_pneus ENABLE ROW LEVEL SECURITY;
CREATE POLICY frota_pneus_filial ON public.frota_pneus FOR ALL TO authenticated
  USING (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id))
  WITH CHECK (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id));
CREATE TRIGGER frota_pneus_touch BEFORE UPDATE ON public.frota_pneus FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE public.frota_pneu_movimentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pneu_id uuid NOT NULL REFERENCES public.frota_pneus(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('cadastro','montagem','desmontagem','rodizio','inspecao','recapagem','sucata','retorno')),
  veiculo_id uuid REFERENCES public.manut_veiculos(id) ON DELETE SET NULL,
  posicao text, km_veiculo integer, sulco numeric(4,1), calibragem numeric(5,1),
  custo numeric(12,2) NOT NULL DEFAULT 0, motivo text,
  data date NOT NULL DEFAULT current_date, usuario_id uuid,
  filial_id uuid REFERENCES public.filiais(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.frota_pneu_movimentos TO authenticated;
GRANT ALL ON public.frota_pneu_movimentos TO service_role;
ALTER TABLE public.frota_pneu_movimentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY frota_pneu_mov_ver ON public.frota_pneu_movimentos FOR SELECT TO authenticated
  USING (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id));
CREATE POLICY frota_pneu_mov_ins ON public.frota_pneu_movimentos FOR INSERT TO authenticated
  WITH CHECK (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id) AND usuario_id = auth.uid());
CREATE INDEX frota_pneu_mov_pneu ON public.frota_pneu_movimentos(pneu_id, data DESC);

-- Postos
CREATE TABLE public.frota_postos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL CHECK (length(btrim(nome)) BETWEEN 2 AND 120),
  tipo text NOT NULL CHECK (tipo IN ('interno','externo')),
  filial_id uuid REFERENCES public.filiais(id) ON DELETE SET NULL,
  combustivel text NOT NULL DEFAULT 'Diesel S10',
  capacidade_litros numeric(10,2),
  fornecedor text, cnpj text, contrato_numero text,
  preco_litro numeric(8,3), vigencia_inicio date, vigencia_fim date,
  dia_fechamento integer CHECK (dia_fechamento BETWEEN 1 AND 31),
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.frota_postos TO authenticated;
GRANT ALL ON public.frota_postos TO service_role;
ALTER TABLE public.frota_postos ENABLE ROW LEVEL SECURITY;
CREATE POLICY frota_postos_filial ON public.frota_postos FOR ALL TO authenticated
  USING (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id))
  WITH CHECK (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id));

-- Turno diário do posto interno
CREATE TABLE public.frota_posto_turnos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  posto_id uuid NOT NULL REFERENCES public.frota_postos(id) ON DELETE CASCADE,
  data date NOT NULL,
  estoque_abertura numeric(10,2) NOT NULL CHECK (estoque_abertura >= 0),
  encerrante_abertura numeric(12,2),
  entradas_litros numeric(10,2) NOT NULL DEFAULT 0 CHECK (entradas_litros >= 0),
  nota_entrada text,
  estoque_fechamento numeric(10,2) CHECK (estoque_fechamento >= 0),
  encerrante_fechamento numeric(12,2),
  status text NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto','fechado')),
  aberto_por uuid, fechado_por uuid, fechado_em timestamptz, observacoes text,
  filial_id uuid REFERENCES public.filiais(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (posto_id, data)
);
GRANT SELECT, INSERT, UPDATE ON public.frota_posto_turnos TO authenticated;
GRANT ALL ON public.frota_posto_turnos TO service_role;
ALTER TABLE public.frota_posto_turnos ENABLE ROW LEVEL SECURITY;
CREATE POLICY frota_turnos_filial ON public.frota_posto_turnos FOR ALL TO authenticated
  USING (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id))
  WITH CHECK (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id));

-- Turno fechado não pode ser alterado
CREATE OR REPLACE FUNCTION public.tg_turno_fechado_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'fechado' THEN RAISE EXCEPTION 'Turno já fechado não pode ser alterado'; END IF;
  IF NEW.status = 'fechado' AND NEW.estoque_fechamento IS NULL THEN RAISE EXCEPTION 'Informe o estoque de fechamento'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER frota_turno_guard BEFORE UPDATE ON public.frota_posto_turnos FOR EACH ROW EXECUTE FUNCTION public.tg_turno_fechado_guard();

-- Medição mensal dos postos externos
CREATE TABLE public.frota_posto_medicoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  posto_id uuid NOT NULL REFERENCES public.frota_postos(id) ON DELETE CASCADE,
  competencia date NOT NULL,
  litros_sistema numeric(12,2) NOT NULL DEFAULT 0,
  valor_sistema numeric(14,2) NOT NULL DEFAULT 0,
  litros_fornecedor numeric(12,2), valor_fornecedor numeric(14,2),
  nota_fiscal text,
  status text NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','conferida','aprovada','contestada')),
  observacoes text, conferido_por uuid, conferido_em timestamptz,
  filial_id uuid REFERENCES public.filiais(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (posto_id, competencia)
);
GRANT SELECT, INSERT, UPDATE ON public.frota_posto_medicoes TO authenticated;
GRANT ALL ON public.frota_posto_medicoes TO service_role;
ALTER TABLE public.frota_posto_medicoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY frota_medicoes_posto_filial ON public.frota_posto_medicoes FOR ALL TO authenticated
  USING (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id))
  WITH CHECK (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id));

ALTER TABLE public.frota_abastecimentos
  ADD COLUMN IF NOT EXISTS posto_id uuid REFERENCES public.frota_postos(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS turno_id uuid REFERENCES public.frota_posto_turnos(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS motorista text;
CREATE INDEX IF NOT EXISTS frota_abast_posto ON public.frota_abastecimentos(posto_id, data);