CREATE TABLE public.bm_send_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  measurement_id uuid NOT NULL UNIQUE REFERENCES public.measurements(id) ON DELETE CASCADE,
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  decisao text NOT NULL CHECK (decisao IN ('aprovado','recusado')),
  valor_liquido_aprovado numeric NOT NULL,
  motivo text,
  decidido_por uuid NOT NULL,
  decidido_em timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.bm_send_approvals IS 'Liberação do gerente geral para enviar o BM aprovado por e-mail ao cliente. Gravada só pela função decide_bm_send.';

GRANT SELECT ON public.bm_send_approvals TO authenticated;
GRANT ALL ON public.bm_send_approvals TO service_role;
ALTER TABLE public.bm_send_approvals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ver liberações das medições acessíveis" ON public.bm_send_approvals
  FOR SELECT TO authenticated
  USING (public.user_can_access_measurement(auth.uid(), measurement_id));

CREATE OR REPLACE FUNCTION public.decide_bm_send(_measurement_id uuid, _aprovar boolean, _motivo text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  m record; uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Faça login para continuar'; END IF;
  IF NOT public.has_role(uid, 'gerente_geral') THEN
    RAISE EXCEPTION 'Somente o gerente geral pode liberar ou recusar o envio do BM';
  END IF;
  SELECT * INTO m FROM measurements WHERE id = _measurement_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Medição não encontrada'; END IF;
  IF m.status <> 'aprovado' THEN
    RAISE EXCEPTION 'A medição precisa estar aprovada pelo gestor antes da liberação do envio';
  END IF;
  IF EXISTS (SELECT 1 FROM billing_cycles WHERE measurement_id = m.id AND bmm_enviado_em IS NOT NULL) THEN
    RAISE EXCEPTION 'Este BM já foi enviado ao cliente';
  END IF;
  IF NOT _aprovar AND coalesce(btrim(_motivo), '') = '' THEN
    RAISE EXCEPTION 'Informe o motivo da recusa';
  END IF;
  INSERT INTO bm_send_approvals (measurement_id, contract_id, decisao, valor_liquido_aprovado, motivo, decidido_por, decidido_em)
  VALUES (m.id, m.contract_id, CASE WHEN _aprovar THEN 'aprovado' ELSE 'recusado' END, coalesce(m.valor_liquido, 0), nullif(btrim(_motivo), ''), uid, now())
  ON CONFLICT (measurement_id) DO UPDATE SET
    decisao = EXCLUDED.decisao, valor_liquido_aprovado = EXCLUDED.valor_liquido_aprovado,
    motivo = EXCLUDED.motivo, decidido_por = EXCLUDED.decidido_por, decidido_em = EXCLUDED.decidido_em;
  RETURN CASE WHEN _aprovar THEN 'aprovado' ELSE 'recusado' END;
END $$;
REVOKE ALL ON FUNCTION public.decide_bm_send(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_bm_send(uuid, boolean, text) TO authenticated;

-- Reabriu a medição ou mudou o valor líquido: a liberação perde a validade.
CREATE OR REPLACE FUNCTION public.tg_clear_bm_send_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status <> 'aprovado' OR NEW.valor_liquido IS DISTINCT FROM OLD.valor_liquido THEN
    DELETE FROM bm_send_approvals WHERE measurement_id = NEW.id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_clear_bm_send_approval
  AFTER UPDATE OF status, valor_liquido ON public.measurements
  FOR EACH ROW EXECUTE FUNCTION public.tg_clear_bm_send_approval();