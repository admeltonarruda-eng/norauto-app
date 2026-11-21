ALTER TABLE public.rh_envio_documentos ADD COLUMN lembretes_enviados int NOT NULL DEFAULT 0, ADD COLUMN ultimo_lembrete_em timestamptz;

CREATE TABLE public.rh_envio_identificacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  documento_id uuid NOT NULL REFERENCES public.rh_envio_documentos(id) ON DELETE CASCADE,
  arquivo_origem text,
  paginas int[] NOT NULL DEFAULT '{}',
  sugerido_colaborador_id uuid REFERENCES public.sgg_colaboradores(id) ON DELETE SET NULL,
  sugerido_por text,
  lido_da_imagem boolean NOT NULL DEFAULT false,
  colaborador_id uuid NOT NULL REFERENCES public.sgg_colaboradores(id) ON DELETE CASCADE,
  acao text NOT NULL CHECK (acao IN ('confirmado','corrigido','manual')),
  usuario_id uuid NOT NULL DEFAULT auth.uid(),
  usuario_nome text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rh_envio_identificacoes_doc ON public.rh_envio_identificacoes(documento_id);
GRANT SELECT, INSERT ON public.rh_envio_identificacoes TO authenticated;
GRANT ALL ON public.rh_envio_identificacoes TO service_role;
ALTER TABLE public.rh_envio_identificacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY rh_ident_ver ON public.rh_envio_identificacoes FOR SELECT TO authenticated USING (public.rh_folha_colaborador(colaborador_id,'ver'));
CREATE POLICY rh_ident_criar ON public.rh_envio_identificacoes FOR INSERT TO authenticated WITH CHECK (
  usuario_id = auth.uid() AND public.rh_folha_colaborador(colaborador_id,'editar')
  AND EXISTS (SELECT 1 FROM public.rh_envio_documentos d WHERE d.id = documento_id AND d.colaborador_id = rh_envio_identificacoes.colaborador_id));