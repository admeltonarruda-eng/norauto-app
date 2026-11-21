CREATE TABLE public.bm_lote_tratativas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  evento_id uuid NOT NULL REFERENCES public.bm_lote_eventos(id) ON DELETE CASCADE,
  justificativa text NOT NULL CHECK (length(btrim(justificativa)) >= 3),
  tratativa text NOT NULL CHECK (length(btrim(tratativa)) >= 3)
);
CREATE INDEX bm_lote_tratativas_evento_idx ON public.bm_lote_tratativas (evento_id, created_at DESC);
GRANT SELECT, INSERT ON public.bm_lote_tratativas TO authenticated;
GRANT ALL ON public.bm_lote_tratativas TO service_role;
ALTER TABLE public.bm_lote_tratativas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ver tratativas do evento visível" ON public.bm_lote_tratativas FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.bm_lote_eventos e WHERE e.id = evento_id));
CREATE POLICY "Registrar tratativa no próprio nome" ON public.bm_lote_tratativas FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid()
    AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor') OR public.has_role(auth.uid(),'fiscal'))
    AND EXISTS (SELECT 1 FROM public.bm_lote_eventos e WHERE e.id = evento_id
      AND jsonb_array_length(e.divergencias) > 0
      AND (e.contract_id IS NULL OR public.user_can_access_contract(auth.uid(), e.contract_id))));