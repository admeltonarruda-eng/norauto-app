CREATE TABLE public.bm_ai_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  measurement_id uuid REFERENCES public.measurements(id) ON DELETE SET NULL,
  file_name text NOT NULL,
  competencia text,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','resolvido')),
  summary text NOT NULL DEFAULT '',
  extracted jsonb NOT NULL DEFAULT '{}'::jsonb,
  issues jsonb NOT NULL DEFAULT '[]'::jsonb,
  ai_model text,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bm_ai_reviews_contract_idx ON public.bm_ai_reviews(contract_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE ON public.bm_ai_reviews TO authenticated;
GRANT ALL ON public.bm_ai_reviews TO service_role;

ALTER TABLE public.bm_ai_reviews ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Ver conferências de contratos acessíveis" ON public.bm_ai_reviews
  FOR SELECT TO authenticated
  USING (public.user_can_access_contract(auth.uid(), contract_id));

CREATE POLICY "Fiscal registra conferência" ON public.bm_ai_reviews
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND public.user_can_access_contract(auth.uid(), contract_id)
    AND (public.has_role(auth.uid(),'fiscal') OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor'))
  );

CREATE POLICY "Fiscal atualiza pendências" ON public.bm_ai_reviews
  FOR UPDATE TO authenticated
  USING (
    public.user_can_access_contract(auth.uid(), contract_id)
    AND (public.has_role(auth.uid(),'fiscal') OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor'))
  )
  WITH CHECK (
    public.user_can_access_contract(auth.uid(), contract_id)
    AND (public.has_role(auth.uid(),'fiscal') OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor'))
  );

CREATE TRIGGER trg_bm_ai_reviews_updated BEFORE UPDATE ON public.bm_ai_reviews
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();