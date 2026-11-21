CREATE TABLE public.manut_cliente_satisfacao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  email text NOT NULL,
  sessao_id uuid,
  respostas jsonb NOT NULL,
  media numeric NOT NULL,
  nps integer NOT NULL CHECK (nps BETWEEN 0 AND 10),
  sugestao text,
  sugestao_status text NOT NULL DEFAULT 'nova' CHECK (sugestao_status IN ('nova','em_analise','concluida','sem_sugestao')),
  tratativa text,
  tratado_por uuid,
  tratado_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX manut_cliente_satisfacao_contrato ON public.manut_cliente_satisfacao(contract_id, created_at DESC);
GRANT SELECT, UPDATE ON public.manut_cliente_satisfacao TO authenticated;
GRANT ALL ON public.manut_cliente_satisfacao TO service_role;
ALTER TABLE public.manut_cliente_satisfacao ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Vê pesquisas dos contratos visíveis" ON public.manut_cliente_satisfacao FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.contracts c WHERE c.id = contract_id));
CREATE POLICY "Trata sugestões dos contratos visíveis" ON public.manut_cliente_satisfacao FOR UPDATE TO authenticated
  USING ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral') OR public.has_role(auth.uid(),'gestor'))
    AND EXISTS (SELECT 1 FROM public.contracts c WHERE c.id = contract_id))
  WITH CHECK (tratado_por = auth.uid());

CREATE OR REPLACE FUNCTION public.manut_satisfacao_so_tratativa() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF auth.role() = 'service_role' THEN RETURN NEW; END IF;
  IF NEW.contract_id IS DISTINCT FROM OLD.contract_id OR NEW.email IS DISTINCT FROM OLD.email OR NEW.respostas IS DISTINCT FROM OLD.respostas
     OR NEW.media IS DISTINCT FROM OLD.media OR NEW.nps IS DISTINCT FROM OLD.nps OR NEW.sugestao IS DISTINCT FROM OLD.sugestao
     OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.sessao_id IS DISTINCT FROM OLD.sessao_id THEN
    RAISE EXCEPTION 'As respostas do cliente não podem ser alteradas.';
  END IF;
  NEW.tratado_em := now();
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.manut_satisfacao_so_tratativa() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER manut_satisfacao_so_tratativa BEFORE UPDATE ON public.manut_cliente_satisfacao FOR EACH ROW EXECUTE FUNCTION public.manut_satisfacao_so_tratativa();
CREATE TRIGGER manut_satisfacao_sem_exclusao BEFORE DELETE ON public.manut_cliente_satisfacao FOR EACH ROW EXECUTE FUNCTION public.manut_autorizacao_cliente_imutavel();