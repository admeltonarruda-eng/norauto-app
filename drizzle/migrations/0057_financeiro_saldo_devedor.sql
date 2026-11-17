CREATE TABLE public.fin_dividas_saldo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa text NOT NULL REFERENCES public.fin_empresas(codigo),
  credor text NOT NULL,
  data_ref date NOT NULL,
  saldo_devedor numeric(14,2) NOT NULL CHECK (saldo_devedor >= 0),
  parcelas_restantes int CHECK (parcelas_restantes IS NULL OR parcelas_restantes >= 0),
  observacao text,
  informado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa, credor, data_ref)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fin_dividas_saldo TO authenticated;
GRANT ALL ON public.fin_dividas_saldo TO service_role;
ALTER TABLE public.fin_dividas_saldo ENABLE ROW LEVEL SECURITY;
CREATE POLICY fin_ds_ver ON public.fin_dividas_saldo FOR SELECT TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'ver')));
CREATE POLICY fin_ds_ins ON public.fin_dividas_saldo FOR INSERT TO authenticated WITH CHECK ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'editar')));
CREATE POLICY fin_ds_upd ON public.fin_dividas_saldo FOR UPDATE TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'editar'))) WITH CHECK ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'editar')));
CREATE POLICY fin_ds_del ON public.fin_dividas_saldo FOR DELETE TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'excluir')));