
CREATE TABLE public.manut_qr_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  veiculo_id uuid NOT NULL REFERENCES public.manut_veiculos(id),
  token text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  versao int NOT NULL DEFAULT 1,
  ativo boolean NOT NULL DEFAULT true,
  expira_em timestamptz,
  revogado_em timestamptz,
  revogado_por uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX manut_qr_tokens_ativo ON public.manut_qr_tokens(veiculo_id) WHERE ativo;
GRANT SELECT, UPDATE ON public.manut_qr_tokens TO authenticated;
GRANT ALL ON public.manut_qr_tokens TO service_role;
ALTER TABLE public.manut_qr_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_qr_tokens_interno ON public.manut_qr_tokens FOR SELECT TO authenticated
  USING (public.manut_interno() AND EXISTS (SELECT 1 FROM public.manut_veiculos v WHERE v.id = veiculo_id));
CREATE POLICY manut_qr_tokens_revogar ON public.manut_qr_tokens FOR UPDATE TO authenticated
  USING (public.manut_interno() AND EXISTS (SELECT 1 FROM public.manut_veiculos v WHERE v.id = veiculo_id))
  WITH CHECK (ativo = false);

CREATE OR REPLACE FUNCTION public.manut_qr_garantir_tokens() RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n int;
BEGIN
  IF NOT public.manut_interno() THEN RAISE EXCEPTION 'Sem permissão.'; END IF;
  INSERT INTO public.manut_qr_tokens (veiculo_id, versao)
  SELECT v.id, coalesce((SELECT max(t.versao) FROM public.manut_qr_tokens t WHERE t.veiculo_id = v.id), 0) + 1
    FROM public.manut_veiculos v
   WHERE v.ativo AND NOT EXISTS (SELECT 1 FROM public.manut_qr_tokens t WHERE t.veiculo_id = v.id AND t.ativo);
  GET DIAGNOSTICS n = ROW_COUNT; RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.manut_qr_garantir_tokens() FROM anon, public;
GRANT EXECUTE ON FUNCTION public.manut_qr_garantir_tokens() TO authenticated;

CREATE OR REPLACE FUNCTION public.tg_manut_qr_tokens_revoga() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.ativo AND NOT NEW.ativo THEN NEW.revogado_em := now(); NEW.revogado_por := auth.uid(); END IF;
  IF NEW.token <> OLD.token OR NEW.veiculo_id <> OLD.veiculo_id OR (NEW.ativo AND NOT OLD.ativo) THEN RAISE EXCEPTION 'QR revogado não volta: gere um novo.'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER manut_qr_tokens_revoga BEFORE UPDATE ON public.manut_qr_tokens FOR EACH ROW EXECUTE FUNCTION public.tg_manut_qr_tokens_revoga();

ALTER TABLE public.contracts
  ADD COLUMN area_cliente_qr boolean NOT NULL DEFAULT true,
  ADD COLUMN cliente_telefones text[] NOT NULL DEFAULT '{}',
  ADD COLUMN cliente_emails text[] NOT NULL DEFAULT '{}';

ALTER TABLE public.manut_solicitacoes
  ADD COLUMN protocolo text,
  ADD COLUMN origem text NOT NULL DEFAULT 'INTERNO' CHECK (origem IN ('INTERNO','QR_ANONIMO','QR_CADASTRADO','MOTORISTA')),
  ADD COLUMN qr_token_id uuid REFERENCES public.manut_qr_tokens(id),
  ADD COLUMN cliente_contract_id uuid REFERENCES public.contracts(id),
  ADD COLUMN contato_nome text,
  ADD COLUMN contato_telefone_original text,
  ADD COLUMN telefone_normalizado text,
  ADD COLUMN contato_email text,
  ADD COLUMN excecao_contrato text,
  ADD COLUMN vinculo_em timestamptz,
  ADD COLUMN vinculo_por text;
UPDATE public.manut_solicitacoes SET protocolo = 'MNT-' || lpad(numero::text, 6, '0') WHERE protocolo IS NULL;
CREATE UNIQUE INDEX manut_solicitacoes_protocolo ON public.manut_solicitacoes(protocolo) WHERE protocolo IS NOT NULL;

CREATE OR REPLACE FUNCTION public.tg_manut_solic_protocolo() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.protocolo IS NULL THEN
      NEW.protocolo := 'MNT-' || to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''), 1, 6));
    END IF;
    IF NEW.origem IN ('QR_ANONIMO','QR_CADASTRADO') AND NEW.qr_token_id IS NULL THEN RAISE EXCEPTION 'Solicitação por QR precisa do QR de origem.'; END IF;
  ELSIF NEW.protocolo IS DISTINCT FROM OLD.protocolo OR NEW.qr_token_id IS DISTINCT FROM OLD.qr_token_id OR NEW.origem <> OLD.origem
     OR NEW.contato_telefone_original IS DISTINCT FROM OLD.contato_telefone_original THEN
    RAISE EXCEPTION 'Protocolo, origem e contato informado não podem ser alterados.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER manut_solic_protocolo BEFORE INSERT OR UPDATE ON public.manut_solicitacoes FOR EACH ROW EXECUTE FUNCTION public.tg_manut_solic_protocolo();

CREATE TABLE public.manut_qr_tentativas (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  qr_token_id uuid,
  ip text,
  tipo text NOT NULL,
  ok boolean NOT NULL,
  em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX manut_qr_tentativas_busca ON public.manut_qr_tentativas(tipo, em);
GRANT ALL ON public.manut_qr_tentativas TO service_role;
ALTER TABLE public.manut_qr_tentativas ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.manut_qr_sessoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  qr_token_id uuid NOT NULL REFERENCES public.manut_qr_tokens(id),
  contract_id uuid NOT NULL REFERENCES public.contracts(id),
  telefone_normalizado text,
  email_normalizado text,
  expira_em timestamptz NOT NULL DEFAULT now() + interval '30 minutes',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.manut_qr_sessoes TO service_role;
ALTER TABLE public.manut_qr_sessoes ENABLE ROW LEVEL SECURITY;
