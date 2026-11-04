ALTER TABLE public.contrato_frota_documentos
  ADD COLUMN modelo_id uuid REFERENCES public.frota_modelos(id) ON DELETE SET NULL,
  ADD COLUMN oficial boolean NOT NULL DEFAULT false,
  ADD COLUMN hash_sha256 text,
  ADD COLUMN codigo_verificacao text,
  ADD COLUMN assinatura_imagem text,
  ADD COLUMN assinado_por uuid,
  ADD COLUMN assinado_em timestamptz,
  ADD COLUMN assinatura_ip text,
  ADD COLUMN assinatura_user_agent text;

ALTER TABLE public.contrato_frota_documentos DROP CONSTRAINT IF EXISTS contrato_frota_documentos_contract_id_versao_key;
CREATE UNIQUE INDEX contrato_frota_documentos_versao_uk
  ON public.contrato_frota_documentos (contract_id, COALESCE(modelo_id, '00000000-0000-0000-0000-000000000000'::uuid), versao);
CREATE UNIQUE INDEX contrato_frota_documentos_codigo_uk
  ON public.contrato_frota_documentos (codigo_verificacao) WHERE codigo_verificacao IS NOT NULL;

-- Documentos oficiais são gravados só pelo servidor, depois de conferir perfil, senha e tabela aprovada.
DROP POLICY IF EXISTS "documentos frota emissao" ON public.contrato_frota_documentos;
REVOKE INSERT ON public.contrato_frota_documentos FROM authenticated;