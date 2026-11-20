CREATE TABLE public.fin_alerta_limites (
  indicador text PRIMARY KEY CHECK (indicador IN ('saldo_hoje','saldo_fim_mes','menor_saldo_30d','necessidade_caixa_30d')),
  limite numeric NOT NULL DEFAULT 0,
  atualizado_por uuid DEFAULT auth.uid(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.fin_alerta_limites TO authenticated;
GRANT ALL ON public.fin_alerta_limites TO service_role;
ALTER TABLE public.fin_alerta_limites ENABLE ROW LEVEL SECURITY;
CREATE POLICY fin_alerta_limites_ver ON public.fin_alerta_limites FOR SELECT TO authenticated
  USING (public.tem_permissao(auth.uid(), 'financeiro', 'ver'));
CREATE POLICY fin_alerta_limites_incluir ON public.fin_alerta_limites FOR INSERT TO authenticated
  WITH CHECK (public.tem_permissao(auth.uid(), 'financeiro', 'editar'));
CREATE POLICY fin_alerta_limites_editar ON public.fin_alerta_limites FOR UPDATE TO authenticated
  USING (public.tem_permissao(auth.uid(), 'financeiro', 'editar'))
  WITH CHECK (public.tem_permissao(auth.uid(), 'financeiro', 'editar'));