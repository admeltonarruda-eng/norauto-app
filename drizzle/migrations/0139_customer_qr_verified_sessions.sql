CREATE TABLE public.manut_qr_verificacoes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 qr_token_id uuid NOT NULL REFERENCES public.manut_qr_tokens(id),
 contract_id uuid NOT NULL REFERENCES public.contracts(id),
 email_normalizado text NOT NULL,
 telefone_normalizado text,
 codigo_hash text NOT NULL CHECK (codigo_hash ~ '^[a-f0-9]{64}$'),
 expira_em timestamptz NOT NULL,
 enviado_em timestamptz,
 consumido_em timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.manut_qr_verificacoes TO service_role;
REVOKE ALL ON public.manut_qr_verificacoes FROM anon, authenticated;
ALTER TABLE public.manut_qr_verificacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manut_qr_sessoes ADD COLUMN verificacao_id uuid REFERENCES public.manut_qr_verificacoes(id);
ALTER TABLE public.manut_qr_sessoes ADD COLUMN verificado_em timestamptz;
CREATE UNIQUE INDEX manut_qr_sessao_verificacao_unica ON public.manut_qr_sessoes(verificacao_id) WHERE verificacao_id IS NOT NULL;
CREATE FUNCTION public.manut_qr_consumir_verificacao(_id uuid, _qr uuid, _contrato uuid, _hash text)
RETURNS TABLE(token text, expira_em timestamptz)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v public.manut_qr_verificacoes; instante timestamptz := clock_timestamp();
BEGIN
 SELECT * INTO v FROM public.manut_qr_verificacoes WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR v.qr_token_id<>_qr OR v.contract_id<>_contrato OR v.codigo_hash<>_hash OR v.enviado_em IS NULL OR v.consumido_em IS NOT NULL OR v.expira_em<=instante THEN RETURN; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.manut_qr_tokens q JOIN public.manut_veiculos a ON a.id=q.veiculo_id JOIN public.contracts c ON c.id=a.contract_id WHERE q.id=_qr AND q.ativo AND (q.expira_em IS NULL OR q.expira_em>instante) AND a.ativo AND c.id=_contrato AND c.area_cliente_qr AND EXISTS (SELECT 1 FROM unnest(c.cliente_emails) e WHERE lower(trim(e))=v.email_normalizado)) THEN RETURN; END IF;
 UPDATE public.manut_qr_verificacoes SET consumido_em=instante WHERE id=v.id;
 RETURN QUERY INSERT INTO public.manut_qr_sessoes(qr_token_id,contract_id,telefone_normalizado,email_normalizado,expira_em,verificacao_id,verificado_em) VALUES(v.qr_token_id,v.contract_id,v.telefone_normalizado,v.email_normalizado,instante+interval '30 minutes',v.id,instante) RETURNING manut_qr_sessoes.token,manut_qr_sessoes.expira_em;
END $$;
REVOKE ALL ON FUNCTION public.manut_qr_consumir_verificacao(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.manut_qr_consumir_verificacao(uuid,uuid,uuid,text) TO service_role;
COMMENT ON TABLE public.manut_qr_verificacoes IS 'Private customer ownership challenges, not an email queue; codes stored only as hashes.';