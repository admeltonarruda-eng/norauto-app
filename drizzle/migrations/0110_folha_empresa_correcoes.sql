CREATE TABLE public.folha_empresa_correcoes (
  chave text PRIMARY KEY,
  origem text NOT NULL,
  empresa text NOT NULL CHECK (empresa IN ('NRT','LOG')),
  usos integer NOT NULL DEFAULT 1,
  corrigido_por uuid NOT NULL DEFAULT auth.uid(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.folha_empresa_correcoes TO authenticated;
GRANT ALL ON public.folha_empresa_correcoes TO service_role;
ALTER TABLE public.folha_empresa_correcoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "equipe le correcoes" ON public.folha_empresa_correcoes FOR SELECT TO authenticated USING ((SELECT public.sgg_pode((SELECT auth.uid()))));
CREATE POLICY "editor grava correcoes" ON public.folha_empresa_correcoes FOR INSERT TO authenticated WITH CHECK (corrigido_por = (SELECT auth.uid()) AND (SELECT public.tem_permissao((SELECT auth.uid()), 'folha', 'editar')));
CREATE POLICY "editor atualiza correcoes" ON public.folha_empresa_correcoes FOR UPDATE TO authenticated USING ((SELECT public.tem_permissao((SELECT auth.uid()), 'folha', 'editar'))) WITH CHECK (corrigido_por = (SELECT auth.uid()));