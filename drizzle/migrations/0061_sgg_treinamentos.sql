CREATE TABLE public.sgg_treinamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  norma text,
  carga_horaria_h numeric(6,2),
  validade_meses integer CHECK (validade_meses IS NULL OR validade_meses > 0),
  aviso_dias integer NOT NULL DEFAULT 30 CHECK (aviso_dias BETWEEN 0 AND 365),
  modalidade text NOT NULL DEFAULT 'interno' CHECK (modalidade IN ('interno','externo')),
  ativo boolean NOT NULL DEFAULT true,
  observacoes text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX sgg_treinamentos_nome_uq ON public.sgg_treinamentos (lower(btrim(nome)));
GRANT SELECT, INSERT, UPDATE ON public.sgg_treinamentos TO authenticated;
GRANT ALL ON public.sgg_treinamentos TO service_role;
ALTER TABLE public.sgg_treinamentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY sgg_treinamentos_ler ON public.sgg_treinamentos FOR SELECT TO authenticated USING ((SELECT public.sgg_pode(auth.uid())));
CREATE POLICY sgg_treinamentos_criar ON public.sgg_treinamentos FOR INSERT TO authenticated WITH CHECK ((SELECT public.sgg_pode(auth.uid())));
CREATE POLICY sgg_treinamentos_editar ON public.sgg_treinamentos FOR UPDATE TO authenticated USING ((SELECT public.sgg_pode(auth.uid()))) WITH CHECK ((SELECT public.sgg_pode(auth.uid())));
CREATE TRIGGER touch_sgg_treinamentos BEFORE UPDATE ON public.sgg_treinamentos FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE public.sgg_treinamento_exigencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  treinamento_id uuid NOT NULL REFERENCES public.sgg_treinamentos(id) ON DELETE CASCADE,
  funcao text NOT NULL CHECK (btrim(funcao) <> ''),
  obrigatorio boolean NOT NULL DEFAULT true,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX sgg_treinamento_exigencias_uq ON public.sgg_treinamento_exigencias (treinamento_id, lower(btrim(funcao)));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sgg_treinamento_exigencias TO authenticated;
GRANT ALL ON public.sgg_treinamento_exigencias TO service_role;
ALTER TABLE public.sgg_treinamento_exigencias ENABLE ROW LEVEL SECURITY;
CREATE POLICY sgg_treinamento_exigencias_tudo ON public.sgg_treinamento_exigencias FOR ALL TO authenticated
  USING ((SELECT public.sgg_pode(auth.uid()))) WITH CHECK ((SELECT public.sgg_pode(auth.uid())));

CREATE TABLE public.sgg_treinamento_turmas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  treinamento_id uuid NOT NULL REFERENCES public.sgg_treinamentos(id) ON DELETE RESTRICT,
  filial_id uuid REFERENCES public.filiais(id),
  codigo text,
  data_inicio date NOT NULL,
  data_fim date,
  horario text,
  carga_horaria_h numeric(6,2),
  entidade text,
  instrutor text,
  local text,
  status text NOT NULL DEFAULT 'planejada' CHECK (status IN ('planejada','realizada','cancelada')),
  custo numeric(14,2) CHECK (custo IS NULL OR custo >= 0),
  nf_numero text,
  observacoes text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (data_fim IS NULL OR data_fim >= data_inicio)
);
CREATE INDEX sgg_treinamento_turmas_data ON public.sgg_treinamento_turmas (data_inicio);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sgg_treinamento_turmas TO authenticated;
GRANT ALL ON public.sgg_treinamento_turmas TO service_role;
ALTER TABLE public.sgg_treinamento_turmas ENABLE ROW LEVEL SECURITY;
CREATE POLICY sgg_filial ON public.sgg_treinamento_turmas FOR ALL TO authenticated
  USING ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT public.filiais_efetivas(auth.uid())))))
  WITH CHECK ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT public.filiais_permitidas(auth.uid())))));
CREATE TRIGGER touch_sgg_treinamento_turmas BEFORE UPDATE ON public.sgg_treinamento_turmas FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE public.sgg_treinamento_participacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  colaborador_id uuid NOT NULL REFERENCES public.sgg_colaboradores(id) ON DELETE CASCADE,
  treinamento_id uuid NOT NULL REFERENCES public.sgg_treinamentos(id) ON DELETE RESTRICT,
  turma_id uuid REFERENCES public.sgg_treinamento_turmas(id) ON DELETE SET NULL,
  filial_id uuid REFERENCES public.filiais(id),
  data_conclusao date NOT NULL,
  presenca text NOT NULL DEFAULT 'presente' CHECK (presenca IN ('presente','ausente')),
  justificativa text,
  validade_manual date,
  carga_horaria_h numeric(6,2),
  certificado_path text,
  certificado_nome text,
  origem text NOT NULL DEFAULT 'manual' CHECK (origem IN ('manual','importacao')),
  fonte text,
  observacoes text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (presenca = 'presente' OR nullif(btrim(justificativa), '') IS NOT NULL),
  CHECK (validade_manual IS NULL OR validade_manual >= data_conclusao)
);
CREATE UNIQUE INDEX sgg_treinamento_participacoes_uq ON public.sgg_treinamento_participacoes (colaborador_id, treinamento_id, data_conclusao);
CREATE INDEX sgg_treinamento_participacoes_turma ON public.sgg_treinamento_participacoes (turma_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sgg_treinamento_participacoes TO authenticated;
GRANT ALL ON public.sgg_treinamento_participacoes TO service_role;
ALTER TABLE public.sgg_treinamento_participacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY sgg_filial ON public.sgg_treinamento_participacoes FOR ALL TO authenticated
  USING ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT public.filiais_efetivas(auth.uid())))))
  WITH CHECK ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT public.filiais_permitidas(auth.uid())))));
CREATE TRIGGER touch_sgg_treinamento_participacoes BEFORE UPDATE ON public.sgg_treinamento_participacoes FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Filial vem sempre do colaborador (participação) ou da filial padrão (turma).
CREATE OR REPLACE FUNCTION public.tg_sgg_treinamento_filial()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'sgg_treinamento_participacoes' THEN
    NEW.filial_id := coalesce((SELECT filial_id FROM public.sgg_colaboradores WHERE id = NEW.colaborador_id), NEW.filial_id);
  END IF;
  IF NEW.filial_id IS NULL THEN NEW.filial_id := public.filial_padrao(auth.uid()); END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.tg_sgg_treinamento_filial() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER sgg_treinamento_part_filial BEFORE INSERT OR UPDATE OF colaborador_id, filial_id ON public.sgg_treinamento_participacoes FOR EACH ROW EXECUTE FUNCTION public.tg_sgg_treinamento_filial();
CREATE TRIGGER sgg_treinamento_turma_filial BEFORE INSERT ON public.sgg_treinamento_turmas FOR EACH ROW EXECUTE FUNCTION public.tg_sgg_treinamento_filial();

CREATE TABLE public.sgg_treinamento_dispensas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  colaborador_id uuid NOT NULL REFERENCES public.sgg_colaboradores(id) ON DELETE CASCADE,
  treinamento_id uuid NOT NULL REFERENCES public.sgg_treinamentos(id) ON DELETE RESTRICT,
  filial_id uuid REFERENCES public.filiais(id),
  motivo text NOT NULL CHECK (length(btrim(motivo)) >= 5),
  valida_ate date,
  aprovado_por uuid NOT NULL,
  aprovado_por_nome text,
  aprovado_em timestamptz NOT NULL DEFAULT now(),
  revogada_em timestamptz,
  revogada_por uuid,
  revogacao_motivo text
);
CREATE UNIQUE INDEX sgg_treinamento_dispensas_ativa_uq ON public.sgg_treinamento_dispensas (colaborador_id, treinamento_id) WHERE revogada_em IS NULL;
GRANT SELECT ON public.sgg_treinamento_dispensas TO authenticated;
GRANT ALL ON public.sgg_treinamento_dispensas TO service_role;
ALTER TABLE public.sgg_treinamento_dispensas ENABLE ROW LEVEL SECURITY;
CREATE POLICY sgg_filial_ler ON public.sgg_treinamento_dispensas FOR SELECT TO authenticated
  USING ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT public.filiais_efetivas(auth.uid())))));

CREATE OR REPLACE FUNCTION public.sgg_treinamento_dispensar(_colaborador uuid, _treinamento uuid, _motivo text, _valida_ate date)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _u uuid := auth.uid(); _filial uuid; _id uuid; _nome text;
BEGIN
  IF _u IS NULL OR NOT (public.has_role(_u, 'admin') OR public.has_role(_u, 'gerente_geral')) THEN
    RAISE EXCEPTION 'Só gerente geral ou admin aprovam dispensa de treinamento.';
  END IF;
  IF length(btrim(coalesce(_motivo, ''))) < 5 THEN RAISE EXCEPTION 'Informe o motivo da dispensa.'; END IF;
  SELECT filial_id INTO _filial FROM public.sgg_colaboradores WHERE id = _colaborador;
  IF NOT FOUND THEN RAISE EXCEPTION 'Colaborador não encontrado.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.sgg_treinamentos WHERE id = _treinamento) THEN RAISE EXCEPTION 'Treinamento não encontrado.'; END IF;
  IF _valida_ate IS NOT NULL AND _valida_ate < current_date THEN RAISE EXCEPTION 'A dispensa não pode terminar no passado.'; END IF;
  SELECT coalesce(full_name, email) INTO _nome FROM public.profiles WHERE id = _u;
  UPDATE public.sgg_treinamento_dispensas SET revogada_em = now(), revogada_por = _u, revogacao_motivo = 'Substituída por nova dispensa'
    WHERE colaborador_id = _colaborador AND treinamento_id = _treinamento AND revogada_em IS NULL;
  INSERT INTO public.sgg_treinamento_dispensas (colaborador_id, treinamento_id, filial_id, motivo, valida_ate, aprovado_por, aprovado_por_nome)
    VALUES (_colaborador, _treinamento, _filial, btrim(_motivo), _valida_ate, _u, _nome) RETURNING id INTO _id;
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.sgg_treinamento_revogar_dispensa(_dispensa uuid, _motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _u uuid := auth.uid();
BEGIN
  IF _u IS NULL OR NOT (public.has_role(_u, 'admin') OR public.has_role(_u, 'gerente_geral')) THEN
    RAISE EXCEPTION 'Só gerente geral ou admin revogam dispensa de treinamento.';
  END IF;
  IF length(btrim(coalesce(_motivo, ''))) < 5 THEN RAISE EXCEPTION 'Informe o motivo da revogação.'; END IF;
  UPDATE public.sgg_treinamento_dispensas SET revogada_em = now(), revogada_por = _u, revogacao_motivo = btrim(_motivo)
    WHERE id = _dispensa AND revogada_em IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Dispensa não encontrada ou já revogada.'; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.sgg_treinamento_dispensar(uuid, uuid, text, date) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.sgg_treinamento_revogar_dispensa(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sgg_treinamento_dispensar(uuid, uuid, text, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sgg_treinamento_revogar_dispensa(uuid, text) TO authenticated;