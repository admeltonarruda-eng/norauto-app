CREATE TABLE public.nada_consta_config (
  contract_id uuid PRIMARY KEY REFERENCES public.contracts(id) ON DELETE CASCADE,
  ativo boolean NOT NULL DEFAULT true,
  oc text NOT NULL,
  cidade text NOT NULL,
  endereco_cliente text,
  objeto text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid DEFAULT auth.uid()
);
GRANT SELECT, INSERT, UPDATE ON public.nada_consta_config TO authenticated;
GRANT ALL ON public.nada_consta_config TO service_role;
ALTER TABLE public.nada_consta_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ver config nada consta" ON public.nada_consta_config FOR SELECT TO authenticated
  USING (public.user_can_access_contract(auth.uid(), contract_id));
CREATE POLICY "Criar config nada consta" ON public.nada_consta_config FOR INSERT TO authenticated
  WITH CHECK ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral')) AND public.user_can_access_contract(auth.uid(), contract_id));
CREATE POLICY "Editar config nada consta" ON public.nada_consta_config FOR UPDATE TO authenticated
  USING ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral')) AND public.user_can_access_contract(auth.uid(), contract_id))
  WITH CHECK ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral')) AND public.user_can_access_contract(auth.uid(), contract_id));

CREATE TABLE public.nada_consta_declaracoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  emitido_por uuid DEFAULT auth.uid(),
  origem text NOT NULL DEFAULT 'manual' CHECK (origem IN ('manual','automatico')),
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  competencia text NOT NULL CHECK (competencia ~ '^\d{4}-\d{2}$'),
  versao int NOT NULL DEFAULT 1 CHECK (versao >= 1),
  motivo_reemissao text,
  data_emissao date NOT NULL,
  dados jsonb NOT NULL,
  texto text NOT NULL,
  sha256 text NOT NULL,
  UNIQUE (contract_id, competencia, versao),
  CHECK (versao = 1 OR length(btrim(coalesce(motivo_reemissao,''))) >= 5)
);
CREATE INDEX nada_consta_decl_contrato_idx ON public.nada_consta_declaracoes (contract_id, competencia DESC);
GRANT SELECT, INSERT ON public.nada_consta_declaracoes TO authenticated;
GRANT ALL ON public.nada_consta_declaracoes TO service_role;
ALTER TABLE public.nada_consta_declaracoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ver declarações nada consta" ON public.nada_consta_declaracoes FOR SELECT TO authenticated
  USING (public.user_can_access_contract(auth.uid(), contract_id));
CREATE POLICY "Emitir declaração nada consta" ON public.nada_consta_declaracoes FOR INSERT TO authenticated
  WITH CHECK (emitido_por = auth.uid() AND origem = 'manual'
    AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral'))
    AND public.user_can_access_contract(auth.uid(), contract_id));