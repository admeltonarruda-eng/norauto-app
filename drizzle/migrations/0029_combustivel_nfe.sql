CREATE TABLE public.combustivel_nfe (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chave text NOT NULL UNIQUE CHECK (chave ~ '^\d{44}$'),
  numero integer NOT NULL,
  serie integer,
  emitente_nome text,
  emitente_cnpj text NOT NULL,
  destinatario_nome text,
  destinatario_cnpj text,
  emissao date NOT NULL,
  vencimento date,
  valor_total numeric(14,2) NOT NULL,
  natureza text,
  estorno boolean NOT NULL DEFAULT false,
  nf_referenciada_chave text,
  itens jsonb NOT NULL DEFAULT '[]'::jsonb,
  arquivo_path text,
  arquivo_nome text,
  filial_id uuid REFERENCES public.filiais(id),
  observacoes text,
  importado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.combustivel_nfe IS 'NF-e de combustível recebidas dos postos (DANFE em PDF); usadas como evidência na repactuação. Uma linha por chave de acesso.';
CREATE INDEX combustivel_nfe_emissao ON public.combustivel_nfe (emissao);
CREATE INDEX combustivel_nfe_emitente ON public.combustivel_nfe (emitente_cnpj, emissao);
GRANT SELECT, INSERT, DELETE ON public.combustivel_nfe TO authenticated;
GRANT ALL ON public.combustivel_nfe TO service_role;
ALTER TABLE public.combustivel_nfe ENABLE ROW LEVEL SECURITY;
CREATE POLICY combustivel_nfe_ver ON public.combustivel_nfe FOR SELECT TO authenticated
  USING ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT public.filiais_efetivas(auth.uid())))));
CREATE POLICY combustivel_nfe_incluir ON public.combustivel_nfe FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT public.filiais_efetivas(auth.uid())))));
CREATE POLICY combustivel_nfe_excluir ON public.combustivel_nfe FOR DELETE TO authenticated
  USING ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT public.filiais_efetivas(auth.uid())))));

CREATE POLICY combustivel_nfe_arquivos_ler ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'combustivel-nfe' AND public.sgg_pode(auth.uid()));
CREATE POLICY combustivel_nfe_arquivos_enviar ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'combustivel-nfe' AND public.sgg_pode(auth.uid()));
CREATE POLICY combustivel_nfe_arquivos_excluir ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'combustivel-nfe' AND public.sgg_pode(auth.uid()));