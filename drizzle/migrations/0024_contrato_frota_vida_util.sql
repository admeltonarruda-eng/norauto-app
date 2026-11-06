CREATE TABLE public.contrato_frota_vida_util (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  modelo_id uuid NOT NULL REFERENCES public.frota_modelos(id) ON DELETE CASCADE,
  sistema text NOT NULL,
  peca text NOT NULL,
  km integer CHECK (km IS NULL OR km > 0),
  meses integer CHECK (meses IS NULL OR meses > 0),
  observacao text,
  ordem integer NOT NULL DEFAULT 0,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (km IS NOT NULL OR meses IS NOT NULL)
);
CREATE INDEX ON public.contrato_frota_vida_util (contract_id, modelo_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contrato_frota_vida_util TO authenticated;
GRANT ALL ON public.contrato_frota_vida_util TO service_role;
ALTER TABLE public.contrato_frota_vida_util ENABLE ROW LEVEL SECURITY;
CREATE POLICY "vida util contrato leitura" ON public.contrato_frota_vida_util FOR SELECT TO authenticated
  USING (public.sgg_pode(auth.uid()) AND public.contrato_na_filial(auth.uid(), contract_id));
CREATE POLICY "vida util contrato insercao" ON public.contrato_frota_vida_util FOR INSERT TO authenticated
  WITH CHECK (public.frota_pode_editar(auth.uid()) AND public.contrato_na_filial(auth.uid(), contract_id));
CREATE POLICY "vida util contrato atualizacao" ON public.contrato_frota_vida_util FOR UPDATE TO authenticated
  USING (public.frota_pode_editar(auth.uid()) AND public.contrato_na_filial(auth.uid(), contract_id))
  WITH CHECK (public.frota_pode_editar(auth.uid()) AND public.contrato_na_filial(auth.uid(), contract_id));
CREATE POLICY "vida util contrato exclusao" ON public.contrato_frota_vida_util FOR DELETE TO authenticated
  USING (public.frota_pode_editar(auth.uid()) AND public.contrato_na_filial(auth.uid(), contract_id));
CREATE TRIGGER contrato_frota_vida_util_touch BEFORE UPDATE ON public.contrato_frota_vida_util
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();