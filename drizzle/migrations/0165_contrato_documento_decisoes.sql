CREATE TABLE public.contrato_documento_decisoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  documento_id uuid NOT NULL REFERENCES public.contrato_documentos(id) ON DELETE RESTRICT,
  contract_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('em_revisao','aprovado','reprovado')),
  observacao text,
  vigencia_inicio date,
  responsavel_id uuid NOT NULL DEFAULT auth.uid(),
  decidido_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cdd_reprovado_obs CHECK (status <> 'reprovado' OR length(coalesce(trim(observacao),'')) > 0),
  CONSTRAINT cdd_aprovado_vig CHECK (status <> 'aprovado' OR vigencia_inicio IS NOT NULL)
);
CREATE INDEX cdd_doc_idx ON public.contrato_documento_decisoes(documento_id, decidido_em DESC);
GRANT SELECT, INSERT ON public.contrato_documento_decisoes TO authenticated;
GRANT ALL ON public.contrato_documento_decisoes TO service_role;
ALTER TABLE public.contrato_documento_decisoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY cdd_select ON public.contrato_documento_decisoes FOR SELECT TO authenticated USING (public.user_can_access_contract(auth.uid(), contract_id));
CREATE POLICY cdd_insert ON public.contrato_documento_decisoes FOR INSERT TO authenticated WITH CHECK (
  responsavel_id = auth.uid()
  AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral') OR public.has_role(auth.uid(),'gestor'))
  AND public.user_can_access_contract(auth.uid(), contract_id)
  AND public.tem_permissao(auth.uid(),'contratos','aprovar')
  AND EXISTS (SELECT 1 FROM public.contrato_documentos d WHERE d.id = documento_id AND d.contract_id = contrato_documento_decisoes.contract_id));