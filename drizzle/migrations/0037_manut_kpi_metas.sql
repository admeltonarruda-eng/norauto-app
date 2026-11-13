CREATE TABLE public.manut_kpi_metas (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  disponibilidade numeric(5,4) NOT NULL DEFAULT 0.95 CHECK (disponibilidade > 0 AND disponibilidade <= 1),
  preventiva numeric(5,4) NOT NULL DEFAULT 0.80 CHECK (preventiva > 0 AND preventiva <= 1),
  plano_preventivo numeric(5,4) NOT NULL DEFAULT 0.95 CHECK (plano_preventivo > 0 AND plano_preventivo <= 1),
  pontualidade numeric(5,4) NOT NULL DEFAULT 0.90 CHECK (pontualidade > 0 AND pontualidade <= 1),
  backlog_dias integer NOT NULL DEFAULT 7 CHECK (backlog_dias BETWEEN 1 AND 365),
  backlog_max integer NOT NULL DEFAULT 0 CHECK (backlog_max BETWEEN 0 AND 10000),
  reincidencia_dias integer NOT NULL DEFAULT 30 CHECK (reincidencia_dias BETWEEN 1 AND 365),
  reincidencia_max numeric(5,4) NOT NULL DEFAULT 0 CHECK (reincidencia_max >= 0 AND reincidencia_max <= 1),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
INSERT INTO public.manut_kpi_metas (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE public.manut_kpi_metas_historico (
  id bigserial PRIMARY KEY,
  antes jsonb,
  depois jsonb NOT NULL,
  alterado_por uuid,
  alterado_em timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, UPDATE ON public.manut_kpi_metas TO authenticated;
GRANT ALL ON public.manut_kpi_metas TO service_role;
GRANT SELECT ON public.manut_kpi_metas_historico TO authenticated;
GRANT ALL ON public.manut_kpi_metas_historico TO service_role;
GRANT USAGE ON SEQUENCE public.manut_kpi_metas_historico_id_seq TO service_role;

ALTER TABLE public.manut_kpi_metas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manut_kpi_metas_historico ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Ver metas de manutenção" ON public.manut_kpi_metas FOR SELECT TO authenticated
  USING (public.tem_permissao(auth.uid(), 'manutencao', 'ver'));
CREATE POLICY "Alterar metas de manutenção" ON public.manut_kpi_metas FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'gerente_geral') OR public.tem_permissao(auth.uid(), 'manutencao', 'aprovar'))
  WITH CHECK (id = 1 AND (public.has_role(auth.uid(), 'gerente_geral') OR public.tem_permissao(auth.uid(), 'manutencao', 'aprovar')));
CREATE POLICY "Ver histórico das metas" ON public.manut_kpi_metas_historico FOR SELECT TO authenticated
  USING (public.tem_permissao(auth.uid(), 'manutencao', 'ver'));

CREATE OR REPLACE FUNCTION public.manut_kpi_metas_log()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.id := 1;
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  INSERT INTO public.manut_kpi_metas_historico (antes, depois, alterado_por)
  VALUES (to_jsonb(OLD) - 'updated_at' - 'updated_by' - 'id', to_jsonb(NEW) - 'updated_at' - 'updated_by' - 'id', auth.uid());
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.manut_kpi_metas_log() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER manut_kpi_metas_log BEFORE UPDATE ON public.manut_kpi_metas
  FOR EACH ROW EXECUTE FUNCTION public.manut_kpi_metas_log();