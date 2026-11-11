-- Relatório de aprovação de pagamento da fatura do posto, assinado pelo gerente geral. Imutável: gravado só pelo servidor.
CREATE TABLE public.frota_fatura_aprovacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fatura_id uuid NOT NULL UNIQUE REFERENCES public.frota_faturas_posto(id) ON DELETE RESTRICT,
  filial_id uuid REFERENCES public.filiais(id) ON DELETE SET NULL,
  decisao text NOT NULL CHECK (decisao IN ('aprovado', 'aprovado_parcial', 'reprovado')),
  valor_fatura numeric NOT NULL,
  valor_sugerido numeric NOT NULL,
  valor_aprovado numeric NOT NULL,
  valor_glosa numeric NOT NULL DEFAULT 0,
  justificativa text,
  conteudo jsonb NOT NULL,
  hash_sha256 text NOT NULL,
  codigo_verificacao text NOT NULL UNIQUE,
  assinatura_imagem text NOT NULL,
  assinante_nome text NOT NULL,
  assinante_cargo text NOT NULL,
  assinante_email text,
  assinado_por uuid NOT NULL,
  assinado_em timestamptz NOT NULL DEFAULT now(),
  assinatura_ip text,
  assinatura_user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.frota_fatura_aprovacoes TO authenticated;
GRANT ALL ON public.frota_fatura_aprovacoes TO service_role;
ALTER TABLE public.frota_fatura_aprovacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY frota_fatura_aprovacoes_ver ON public.frota_fatura_aprovacoes FOR SELECT TO authenticated
  USING ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT public.filiais_efetivas(auth.uid())))));
CREATE INDEX frota_fatura_aprovacoes_criado ON public.frota_fatura_aprovacoes (created_at DESC);