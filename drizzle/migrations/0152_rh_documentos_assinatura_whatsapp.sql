CREATE TABLE public.rh_envio_lotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('holerite','folha','ponto')),
  competencia text NOT NULL CHECK (competencia ~ '^\d{4}-\d{2}$'),
  arquivos text[] NOT NULL DEFAULT '{}',
  criado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.rh_envio_lotes TO authenticated;
GRANT ALL ON public.rh_envio_lotes TO service_role;
ALTER TABLE public.rh_envio_lotes ENABLE ROW LEVEL SECURITY;
CREATE POLICY rh_lotes_ver ON public.rh_envio_lotes FOR SELECT TO authenticated USING (public.tem_permissao(auth.uid(),'folha','ver'));
CREATE POLICY rh_lotes_criar ON public.rh_envio_lotes FOR INSERT TO authenticated WITH CHECK (public.tem_permissao(auth.uid(),'folha','editar') AND criado_por = auth.uid());

CREATE TABLE public.rh_envio_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lote_id uuid NOT NULL REFERENCES public.rh_envio_lotes(id) ON DELETE CASCADE,
  colaborador_id uuid NOT NULL REFERENCES public.sgg_colaboradores(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('holerite','folha','ponto')),
  competencia text NOT NULL CHECK (competencia ~ '^\d{4}-\d{2}$'),
  arquivo_origem text,
  paginas int[] NOT NULL DEFAULT '{}',
  identificado_por text NOT NULL CHECK (identificado_por IN ('cpf','matricula','nome','manual')),
  storage_path text NOT NULL,
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  token text UNIQUE CHECK (token ~ '^[a-f0-9]{64}$'),
  expira_em timestamptz,
  envio_canal text CHECK (envio_canal IN ('whatsapp','link')),
  enviado_em timestamptz,
  enviado_por uuid,
  telefone text,
  whatsapp_message_id text UNIQUE,
  whatsapp_status text CHECK (whatsapp_status IN ('accepted','sent','delivered','read','failed')),
  whatsapp_status_em timestamptz,
  whatsapp_erro text,
  assinado_em timestamptz,
  assinado_nome text,
  assinado_documento text,
  assinatura_png text,
  conteudo_hash text,
  ip text,
  user_agent text,
  revogado_em timestamptz,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (colaborador_id, tipo, competencia, sha256)
);
CREATE INDEX rh_envio_documentos_lote ON public.rh_envio_documentos(lote_id);
GRANT SELECT, INSERT, DELETE ON public.rh_envio_documentos TO authenticated;
GRANT ALL ON public.rh_envio_documentos TO service_role;
ALTER TABLE public.rh_envio_documentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY rh_docs_ver ON public.rh_envio_documentos FOR SELECT TO authenticated USING (public.rh_folha_colaborador(colaborador_id,'ver'));
CREATE POLICY rh_docs_criar ON public.rh_envio_documentos FOR INSERT TO authenticated WITH CHECK (
  public.rh_folha_colaborador(colaborador_id,'editar') AND token IS NULL AND enviado_em IS NULL AND assinado_em IS NULL AND whatsapp_message_id IS NULL);
CREATE POLICY rh_docs_excluir ON public.rh_envio_documentos FOR DELETE TO authenticated USING (
  public.rh_folha_colaborador(colaborador_id,'editar') AND enviado_em IS NULL);

CREATE TABLE public.whatsapp_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id text NOT NULL UNIQUE,
  event text NOT NULL,
  payload jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  processing_error text,
  tentativas int NOT NULL DEFAULT 0,
  proxima_tentativa timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX whatsapp_webhook_pendentes ON public.whatsapp_webhook_events(proxima_tentativa) WHERE processed_at IS NULL;
GRANT ALL ON public.whatsapp_webhook_events TO service_role;
ALTER TABLE public.whatsapp_webhook_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY rh_assin_ler ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'rh-documentos-assinatura' AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  AND public.rh_folha_colaborador(((storage.foldername(name))[1])::uuid,'ver'));
CREATE POLICY rh_assin_enviar ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'rh-documentos-assinatura' AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  AND public.rh_folha_colaborador(((storage.foldername(name))[1])::uuid,'editar'));
CREATE POLICY rh_assin_excluir ON storage.objects FOR DELETE TO authenticated USING (
  bucket_id = 'rh-documentos-assinatura' AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  AND public.rh_folha_colaborador(((storage.foldername(name))[1])::uuid,'editar'));