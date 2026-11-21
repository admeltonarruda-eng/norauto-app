CREATE TABLE public.bm_lote_eventos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  lote_id uuid NOT NULL,
  arquivo_nome text NOT NULL,
  arquivo_sha256 text NOT NULL,
  tipo_documento text NOT NULL,
  acao text NOT NULL CHECK (acao IN ('identificado','conferido','arquivado','lancado','falhou')),
  contract_id uuid REFERENCES public.contracts(id) ON DELETE SET NULL,
  measurement_id uuid REFERENCES public.measurements(id) ON DELETE SET NULL,
  competencia text,
  valor numeric,
  divergencias jsonb NOT NULL DEFAULT '[]'::jsonb,
  detalhe text
);
CREATE INDEX bm_lote_eventos_sha_idx ON public.bm_lote_eventos (arquivo_sha256, created_at DESC);
CREATE INDEX bm_lote_eventos_contrato_idx ON public.bm_lote_eventos (contract_id, created_at DESC);
GRANT SELECT, INSERT ON public.bm_lote_eventos TO authenticated;
GRANT ALL ON public.bm_lote_eventos TO service_role;
ALTER TABLE public.bm_lote_eventos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ver histórico do lote" ON public.bm_lote_eventos FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR (contract_id IS NOT NULL AND public.user_can_access_contract(auth.uid(), contract_id)));
CREATE POLICY "Registrar no próprio nome" ON public.bm_lote_eventos FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid()
    AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor') OR public.has_role(auth.uid(),'fiscal'))
    AND (contract_id IS NULL OR public.user_can_access_contract(auth.uid(), contract_id)));