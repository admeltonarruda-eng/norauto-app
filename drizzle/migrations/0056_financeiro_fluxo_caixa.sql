CREATE TABLE public.fin_empresas (
  codigo text PRIMARY KEY,
  nome text NOT NULL,
  arquivo text NOT NULL,
  drive_id text NOT NULL,
  item_id text NOT NULL,
  aba text NOT NULL DEFAULT 'FC DIÁRIO - FINANCEIRO',
  saldo_inicial numeric(14,2),
  saldo_inicial_ref text,
  ordem int NOT NULL DEFAULT 0,
  ativo boolean NOT NULL DEFAULT true
);
CREATE TABLE public.fin_lancamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa text NOT NULL REFERENCES public.fin_empresas(codigo),
  origem text NOT NULL DEFAULT 'planilha_sharepoint',
  origem_id text NOT NULL,
  linha int,
  competencia date NOT NULL,
  data date NOT NULL,
  data_lida date,
  descricao text,
  finalidade text,
  finalidade_norm text NOT NULL DEFAULT '',
  tipo text NOT NULL CHECK (tipo IN ('entrada','saida')),
  valor numeric(14,2) NOT NULL CHECK (valor > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa, origem, origem_id)
);
CREATE INDEX fin_lancamentos_empresa_data ON public.fin_lancamentos (empresa, data);
CREATE TABLE public.fin_finalidade_mapa (
  finalidade_norm text NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('entrada','saida')),
  conta_codigo text NOT NULL,
  situacao text NOT NULL DEFAULT 'confirmada' CHECK (situacao IN ('sugerida','confirmada')),
  atualizado_por uuid,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (finalidade_norm, tipo)
);
CREATE TABLE public.fin_lancamento_classificacao (
  empresa text NOT NULL REFERENCES public.fin_empresas(codigo),
  origem_id text NOT NULL,
  conta_codigo text NOT NULL,
  motivo text,
  atualizado_por uuid,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (empresa, origem_id)
);
CREATE TABLE public.fin_classificacao_historico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alvo text NOT NULL,
  chave text NOT NULL,
  conta_anterior text,
  conta_nova text,
  situacao text,
  usuario uuid,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.fin_saldos_iniciais (
  empresa text NOT NULL REFERENCES public.fin_empresas(codigo),
  banco text NOT NULL,
  data date,
  saldo numeric(14,2) NOT NULL,
  PRIMARY KEY (empresa, banco)
);
CREATE TABLE public.fin_meses (
  empresa text NOT NULL REFERENCES public.fin_empresas(codigo),
  competencia date NOT NULL,
  total_receber_planilha numeric(14,2),
  total_pagar_planilha numeric(14,2),
  PRIMARY KEY (empresa, competencia)
);
CREATE TABLE public.fin_sync_execucoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa text NOT NULL REFERENCES public.fin_empresas(codigo),
  gatilho text NOT NULL,
  usuario uuid,
  status text NOT NULL DEFAULT 'rodando',
  iniciado_em timestamptz NOT NULL DEFAULT now(),
  concluido_em timestamptz,
  linhas_lidas int NOT NULL DEFAULT 0,
  lancamentos int NOT NULL DEFAULT 0,
  inseridos int NOT NULL DEFAULT 0,
  atualizados int NOT NULL DEFAULT 0,
  removidos int NOT NULL DEFAULT 0,
  sem_mudanca int NOT NULL DEFAULT 0,
  datas_corrigidas int NOT NULL DEFAULT 0,
  sem_valor int NOT NULL DEFAULT 0,
  saldo_final_planilha numeric(14,2),
  amostra jsonb NOT NULL DEFAULT '[]'::jsonb,
  erro text
);
CREATE INDEX fin_sync_execucoes_empresa ON public.fin_sync_execucoes (empresa, iniciado_em DESC);
CREATE TABLE public.fin_saldos_banco (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa text NOT NULL REFERENCES public.fin_empresas(codigo),
  banco text NOT NULL,
  data date NOT NULL,
  saldo_extrato numeric(14,2) NOT NULL,
  observacao text,
  informado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa, banco, data)
);

GRANT SELECT ON public.fin_empresas, public.fin_lancamentos, public.fin_saldos_iniciais, public.fin_meses, public.fin_sync_execucoes, public.fin_classificacao_historico TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fin_finalidade_mapa, public.fin_lancamento_classificacao, public.fin_saldos_banco TO authenticated;
GRANT ALL ON public.fin_empresas, public.fin_lancamentos, public.fin_finalidade_mapa, public.fin_lancamento_classificacao, public.fin_classificacao_historico, public.fin_saldos_iniciais, public.fin_meses, public.fin_sync_execucoes, public.fin_saldos_banco TO service_role;

ALTER TABLE public.fin_empresas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_lancamentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_finalidade_mapa ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_lancamento_classificacao ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_classificacao_historico ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_saldos_iniciais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_meses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_sync_execucoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_saldos_banco ENABLE ROW LEVEL SECURITY;

CREATE POLICY fin_empresas_ver ON public.fin_empresas FOR SELECT TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'ver')));
CREATE POLICY fin_lancamentos_ver ON public.fin_lancamentos FOR SELECT TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'ver')));
CREATE POLICY fin_saldos_iniciais_ver ON public.fin_saldos_iniciais FOR SELECT TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'ver')));
CREATE POLICY fin_meses_ver ON public.fin_meses FOR SELECT TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'ver')));
CREATE POLICY fin_sync_ver ON public.fin_sync_execucoes FOR SELECT TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'ver')));
CREATE POLICY fin_hist_ver ON public.fin_classificacao_historico FOR SELECT TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'ver')));
CREATE POLICY fin_mapa_ver ON public.fin_finalidade_mapa FOR SELECT TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'ver')));
CREATE POLICY fin_mapa_ins ON public.fin_finalidade_mapa FOR INSERT TO authenticated WITH CHECK ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'editar')));
CREATE POLICY fin_mapa_upd ON public.fin_finalidade_mapa FOR UPDATE TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'editar'))) WITH CHECK ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'editar')));
CREATE POLICY fin_mapa_del ON public.fin_finalidade_mapa FOR DELETE TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'editar')));
CREATE POLICY fin_lc_ver ON public.fin_lancamento_classificacao FOR SELECT TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'ver')));
CREATE POLICY fin_lc_ins ON public.fin_lancamento_classificacao FOR INSERT TO authenticated WITH CHECK ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'editar')));
CREATE POLICY fin_lc_upd ON public.fin_lancamento_classificacao FOR UPDATE TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'editar'))) WITH CHECK ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'editar')));
CREATE POLICY fin_lc_del ON public.fin_lancamento_classificacao FOR DELETE TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'editar')));
CREATE POLICY fin_sb_ver ON public.fin_saldos_banco FOR SELECT TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'ver')));
CREATE POLICY fin_sb_ins ON public.fin_saldos_banco FOR INSERT TO authenticated WITH CHECK ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'editar')));
CREATE POLICY fin_sb_upd ON public.fin_saldos_banco FOR UPDATE TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'editar'))) WITH CHECK ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'editar')));
CREATE POLICY fin_sb_del ON public.fin_saldos_banco FOR DELETE TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financeiro', 'excluir')));

CREATE OR REPLACE FUNCTION public.fin_classificacao_carimbo() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP <> 'DELETE' THEN
    NEW.atualizado_por := auth.uid();
    NEW.atualizado_em := now();
  END IF;
  IF TG_TABLE_NAME = 'fin_finalidade_mapa' THEN
    IF TG_OP = 'DELETE' THEN
      INSERT INTO public.fin_classificacao_historico (alvo, chave, conta_anterior, conta_nova, situacao, usuario)
      VALUES ('finalidade', OLD.finalidade_norm || ' | ' || OLD.tipo, OLD.conta_codigo, NULL, 'desfeita', auth.uid());
      RETURN OLD;
    END IF;
    IF TG_OP = 'INSERT' OR OLD.conta_codigo IS DISTINCT FROM NEW.conta_codigo OR OLD.situacao IS DISTINCT FROM NEW.situacao THEN
      INSERT INTO public.fin_classificacao_historico (alvo, chave, conta_anterior, conta_nova, situacao, usuario)
      VALUES ('finalidade', NEW.finalidade_norm || ' | ' || NEW.tipo, CASE WHEN TG_OP = 'UPDATE' THEN OLD.conta_codigo END, NEW.conta_codigo, NEW.situacao, auth.uid());
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    INSERT INTO public.fin_classificacao_historico (alvo, chave, conta_anterior, conta_nova, situacao, usuario)
    VALUES ('lancamento', OLD.empresa || ' | ' || OLD.origem_id, OLD.conta_codigo, NULL, 'desfeita', auth.uid());
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' OR OLD.conta_codigo IS DISTINCT FROM NEW.conta_codigo THEN
    INSERT INTO public.fin_classificacao_historico (alvo, chave, conta_anterior, conta_nova, situacao, usuario)
    VALUES ('lancamento', NEW.empresa || ' | ' || NEW.origem_id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.conta_codigo END, NEW.conta_codigo, 'manual', auth.uid());
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.fin_classificacao_carimbo() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER fin_mapa_carimbo BEFORE INSERT OR UPDATE OR DELETE ON public.fin_finalidade_mapa FOR EACH ROW EXECUTE FUNCTION public.fin_classificacao_carimbo();
CREATE TRIGGER fin_lc_carimbo BEFORE INSERT OR UPDATE OR DELETE ON public.fin_lancamento_classificacao FOR EACH ROW EXECUTE FUNCTION public.fin_classificacao_carimbo();

INSERT INTO public.permissoes_perfil (role, modulo, ver, editar, excluir, aprovar)
SELECT DISTINCT role, 'financeiro', role = 'gerente_geral', role = 'gerente_geral', role = 'gerente_geral', role = 'gerente_geral'
FROM public.permissoes_perfil
ON CONFLICT DO NOTHING;

INSERT INTO public.fin_empresas (codigo, nome, arquivo, drive_id, item_id, ordem) VALUES
  ('NRT', 'Norauto Rent a Car', 'FLUXO DE CAIXA NRT - GERAL 2026 (2).xlsx', 'b!TI2akWpcjkqlrax0se3fjiIBbn7zDe9JjOVu7zLTI3ehb-6eCs2JQ6yJJQ3qoUDP', '01SPMO7AV42JPNZGTLLBCJWXDLFGM7FXMJ', 1),
  ('LOG', 'Norauto Logística', 'FLUXO DE CAIXA LOG - GERAL 2026.xlsx', 'b!TI2akWpcjkqlrax0se3fjiIBbn7zDe9JjOVu7zLTI3ehb-6eCs2JQ6yJJQ3qoUDP', '01SPMO7AQT4X54OK7YUFA26ZZ3KZXGRH4E', 2);