CREATE TABLE public.fin_lancamento_duplicidades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lancamento_id uuid NOT NULL,
  mantido_id uuid,
  decisao text NOT NULL CHECK (decisao IN ('excluir','manter')),
  motivo text NOT NULL CHECK (length(trim(motivo)) > 0),
  decidido_por uuid DEFAULT auth.uid(),
  decidido_em timestamptz NOT NULL DEFAULT now(),
  desfeito_por uuid,
  desfeito_em timestamptz
);
CREATE UNIQUE INDEX fin_lanc_dup_ativa ON public.fin_lancamento_duplicidades (lancamento_id) WHERE desfeito_em IS NULL;
GRANT SELECT, INSERT, UPDATE ON public.fin_lancamento_duplicidades TO authenticated;
GRANT ALL ON public.fin_lancamento_duplicidades TO service_role;
ALTER TABLE public.fin_lancamento_duplicidades ENABLE ROW LEVEL SECURITY;
CREATE POLICY fin_dup_ver ON public.fin_lancamento_duplicidades FOR SELECT TO authenticated
  USING ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'ver')));
CREATE POLICY fin_dup_ins ON public.fin_lancamento_duplicidades FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'editar')) AND decidido_por = auth.uid() AND desfeito_em IS NULL);
CREATE POLICY fin_dup_upd ON public.fin_lancamento_duplicidades FOR UPDATE TO authenticated
  USING ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'editar')) AND desfeito_em IS NULL)
  WITH CHECK (desfeito_por = auth.uid() AND desfeito_em IS NOT NULL);