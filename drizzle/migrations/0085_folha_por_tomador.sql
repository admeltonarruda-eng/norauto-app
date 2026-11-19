CREATE TABLE public.folha_tomadores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa text NOT NULL CHECK (empresa IN ('NRT','LOG')),
  lotacao_codigo text NOT NULL,
  lotacao_nome text NOT NULL,
  nome text NOT NULL,
  contract_id uuid REFERENCES public.contracts(id) ON DELETE SET NULL,
  cnpj text, centro_custo text, responsavel text, email text,
  interno boolean NOT NULL DEFAULT false,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa, lotacao_codigo, lotacao_nome)
);
CREATE TABLE public.folha_competencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa text NOT NULL CHECK (empresa IN ('NRT','LOG')),
  competencia date NOT NULL,
  etapa text NOT NULL DEFAULT 'preparacao' CHECK (etapa IN ('preparacao','importacao','validacao','fechamento','comprovantes','distribuicao','encerrada')),
  data_fechamento date,
  fechada_em timestamptz, fechada_por uuid, encerrada_em timestamptz,
  observacoes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa, competencia)
);
CREATE TABLE public.folha_importacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competencia_id uuid NOT NULL REFERENCES public.folha_competencias(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('folha','comprovantes')),
  arquivo_nome text NOT NULL, arquivo_path text, sha256 text NOT NULL,
  total_lido numeric(14,2), total_esperado numeric(14,2), registros integer,
  criado_por uuid DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (competencia_id, sha256)
);
CREATE TABLE public.folha_funcionarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competencia_id uuid NOT NULL REFERENCES public.folha_competencias(id) ON DELETE CASCADE,
  importacao_id uuid REFERENCES public.folha_importacoes(id) ON DELETE CASCADE,
  tomador_id uuid REFERENCES public.folha_tomadores(id),
  colaborador_id uuid REFERENCES public.sgg_colaboradores(id) ON DELETE SET NULL,
  matricula text NOT NULL, nome text NOT NULL, cargo text, admissao date, situacao text, salario_contratual numeric(14,2),
  rendimentos numeric(14,2) NOT NULL DEFAULT 0, descontos numeric(14,2) NOT NULL DEFAULT 0, liquido numeric(14,2) NOT NULL DEFAULT 0,
  base_inss numeric(14,2) NOT NULL DEFAULT 0, base_inss_patronal numeric(14,2) NOT NULL DEFAULT 0, base_irrf numeric(14,2) NOT NULL DEFAULT 0,
  base_fgts numeric(14,2) NOT NULL DEFAULT 0, fgts numeric(14,2) NOT NULL DEFAULT 0,
  lotacao_nome text,
  UNIQUE (competencia_id, matricula, lotacao_nome)
);
CREATE INDEX ON public.folha_funcionarios (competencia_id);
CREATE TABLE public.folha_lancamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  funcionario_id uuid NOT NULL REFERENCES public.folha_funcionarios(id) ON DELETE CASCADE,
  competencia_id uuid NOT NULL REFERENCES public.folha_competencias(id) ON DELETE CASCADE,
  rubrica text NOT NULL, tipo text NOT NULL CHECK (tipo IN ('rendimento','desconto')),
  valor numeric(14,2) NOT NULL, referencia numeric(14,4)
);
CREATE INDEX ON public.folha_lancamentos (competencia_id);
CREATE TABLE public.folha_rubricas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa text NOT NULL CHECK (empresa IN ('NRT','LOG')),
  codigo text, descricao text NOT NULL, tipo text NOT NULL CHECK (tipo IN ('rendimento','desconto')),
  classe text CHECK (classe IN ('provento','desconto','encargo','beneficio','informativo')),
  UNIQUE (empresa, descricao, tipo)
);
CREATE TABLE public.folha_rateios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  funcionario_id uuid NOT NULL REFERENCES public.folha_funcionarios(id) ON DELETE CASCADE,
  tomador_id uuid NOT NULL REFERENCES public.folha_tomadores(id),
  percentual numeric(6,2) NOT NULL CHECK (percentual > 0 AND percentual <= 100),
  motivo text,
  UNIQUE (funcionario_id, tomador_id)
);
CREATE TABLE public.folha_comprovantes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competencia_id uuid NOT NULL REFERENCES public.folha_competencias(id) ON DELETE CASCADE,
  importacao_id uuid REFERENCES public.folha_importacoes(id) ON DELETE CASCADE,
  funcionario_id uuid REFERENCES public.folha_funcionarios(id) ON DELETE SET NULL,
  pagina integer NOT NULL, arquivo_path text,
  empresa_pagadora text, favorecido text NOT NULL, agencia text, conta text,
  valor numeric(14,2) NOT NULL, pago_em timestamptz, ctrl text, autenticacao text, info text,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','recebido','validado','divergente')),
  observacao text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX folha_comprovantes_aut ON public.folha_comprovantes (autenticacao) WHERE autenticacao IS NOT NULL;
CREATE TABLE public.folha_ocorrencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competencia_id uuid NOT NULL REFERENCES public.folha_competencias(id) ON DELETE CASCADE,
  chave text NOT NULL, tipo text NOT NULL, gravidade text NOT NULL CHECK (gravidade IN ('critica','aviso')),
  descricao text, valor_esperado numeric(14,2), valor_apurado numeric(14,2),
  status text NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','justificada','resolvida')),
  justificativa text, responsavel text, prazo date,
  atualizado_por uuid DEFAULT auth.uid(), atualizado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (competencia_id, chave)
);
CREATE TABLE public.folha_auditoria (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tabela text NOT NULL, registro_id uuid, acao text NOT NULL, antes jsonb, depois jsonb,
  usuario uuid, criado_em timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.folha_tomadores, public.folha_importacoes, public.folha_funcionarios, public.folha_lancamentos, public.folha_rubricas, public.folha_rateios, public.folha_comprovantes, public.folha_ocorrencias TO authenticated;
GRANT SELECT, INSERT ON public.folha_competencias TO authenticated;
GRANT SELECT ON public.folha_auditoria TO authenticated;
GRANT ALL ON public.folha_tomadores, public.folha_competencias, public.folha_importacoes, public.folha_funcionarios, public.folha_lancamentos, public.folha_rubricas, public.folha_rateios, public.folha_comprovantes, public.folha_ocorrencias, public.folha_auditoria TO service_role;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['folha_tomadores','folha_competencias','folha_importacoes','folha_funcionarios','folha_lancamentos','folha_rubricas','folha_rateios','folha_comprovantes','folha_ocorrencias','folha_auditoria'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY folha_ver ON public.%I FOR SELECT TO authenticated USING (public.tem_permissao(auth.uid(), ''folha'', ''ver''))', t);
    IF t NOT IN ('folha_auditoria') THEN
      EXECUTE format('CREATE POLICY folha_inserir ON public.%I FOR INSERT TO authenticated WITH CHECK (public.tem_permissao(auth.uid(), ''folha'', ''editar''))', t);
    END IF;
    IF t NOT IN ('folha_auditoria','folha_competencias') THEN
      EXECUTE format('CREATE POLICY folha_editar ON public.%I FOR UPDATE TO authenticated USING (public.tem_permissao(auth.uid(), ''folha'', ''editar'')) WITH CHECK (public.tem_permissao(auth.uid(), ''folha'', ''editar''))', t);
      EXECUTE format('CREATE POLICY folha_excluir ON public.%I FOR DELETE TO authenticated USING (public.tem_permissao(auth.uid(), ''folha'', ''editar''))', t);
    END IF;
  END LOOP;
END $$;

-- Nada da competência muda depois do fechamento (exceto status de comprovantes e pendências).
CREATE OR REPLACE FUNCTION public.tg_folha_competencia_aberta() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid; _e text;
BEGIN
  _c := CASE WHEN TG_OP = 'DELETE' THEN OLD.competencia_id ELSE NEW.competencia_id END;
  SELECT etapa INTO _e FROM public.folha_competencias WHERE id = _c;
  IF _e IN ('comprovantes','distribuicao','encerrada') AND TG_TABLE_NAME IN ('folha_funcionarios','folha_lancamentos','folha_importacoes') THEN
    RAISE EXCEPTION 'Competência fechada: a folha não pode mais ser alterada.';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER folha_func_aberta BEFORE INSERT OR UPDATE OR DELETE ON public.folha_funcionarios FOR EACH ROW EXECUTE FUNCTION public.tg_folha_competencia_aberta();
CREATE TRIGGER folha_lanc_aberta BEFORE INSERT OR UPDATE OR DELETE ON public.folha_lancamentos FOR EACH ROW EXECUTE FUNCTION public.tg_folha_competencia_aberta();
CREATE TRIGGER folha_imp_aberta BEFORE INSERT OR UPDATE OR DELETE ON public.folha_importacoes FOR EACH ROW EXECUTE FUNCTION public.tg_folha_competencia_aberta();

CREATE OR REPLACE FUNCTION public.tg_folha_auditar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'folha_comprovantes' AND TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.funcionario_id IS NOT DISTINCT FROM OLD.funcionario_id THEN RETURN NEW; END IF;
  INSERT INTO public.folha_auditoria (tabela, registro_id, acao, antes, depois, usuario)
  VALUES (TG_TABLE_NAME, CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END, lower(TG_OP),
    CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END, CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END, auth.uid());
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER folha_aud_tom AFTER INSERT OR UPDATE OR DELETE ON public.folha_tomadores FOR EACH ROW EXECUTE FUNCTION public.tg_folha_auditar();
CREATE TRIGGER folha_aud_rat AFTER INSERT OR UPDATE OR DELETE ON public.folha_rateios FOR EACH ROW EXECUTE FUNCTION public.tg_folha_auditar();
CREATE TRIGGER folha_aud_comp AFTER UPDATE ON public.folha_comprovantes FOR EACH ROW EXECUTE FUNCTION public.tg_folha_auditar();
CREATE TRIGGER folha_aud_occ AFTER INSERT OR UPDATE ON public.folha_ocorrencias FOR EACH ROW EXECUTE FUNCTION public.tg_folha_auditar();
CREATE TRIGGER folha_aud_cmp AFTER INSERT OR UPDATE ON public.folha_competencias FOR EACH ROW EXECUTE FUNCTION public.tg_folha_auditar();
REVOKE ALL ON FUNCTION public.tg_folha_auditar(), public.tg_folha_competencia_aberta() FROM PUBLIC, anon, authenticated;

-- Avança (ou volta, com motivo) a etapa da competência.
CREATE OR REPLACE FUNCTION public.folha_mudar_etapa(_competencia uuid, _etapa text, _motivo text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.folha_competencias; ordem text[] := ARRAY['preparacao','importacao','validacao','fechamento','comprovantes','distribuicao','encerrada']; i_old int; i_new int; n int;
BEGIN
  SELECT * INTO c FROM public.folha_competencias WHERE id = _competencia FOR UPDATE;
  IF c.id IS NULL THEN RAISE EXCEPTION 'Competência não encontrada.'; END IF;
  i_old := array_position(ordem, c.etapa); i_new := array_position(ordem, _etapa);
  IF i_new IS NULL THEN RAISE EXCEPTION 'Etapa inválida.'; END IF;
  IF NOT public.tem_permissao(auth.uid(), 'folha', CASE WHEN i_new >= 5 OR i_new < i_old THEN 'aprovar' ELSE 'editar' END) THEN RAISE EXCEPTION 'Sem permissão para esta etapa.'; END IF;
  IF i_new < i_old AND length(trim(coalesce(_motivo,''))) < 5 THEN RAISE EXCEPTION 'Informe o motivo para reabrir.'; END IF;
  IF i_new > i_old + 1 THEN RAISE EXCEPTION 'Avance uma etapa por vez.'; END IF;
  IF i_new >= 5 AND i_old < 5 THEN
    SELECT count(*) INTO n FROM public.folha_ocorrencias WHERE competencia_id = c.id AND gravidade = 'critica' AND status = 'aberta';
    IF n > 0 THEN RAISE EXCEPTION 'Há % pendência(s) crítica(s) em aberto: resolva ou justifique antes de fechar.', n; END IF;
    SELECT count(*) INTO n FROM public.folha_funcionarios WHERE competencia_id = c.id AND tomador_id IS NULL;
    IF n > 0 THEN RAISE EXCEPTION 'Há % colaborador(es) sem tomador.', n; END IF;
    SELECT count(*) INTO n FROM (SELECT funcionario_id FROM public.folha_rateios r JOIN public.folha_funcionarios f ON f.id = r.funcionario_id WHERE f.competencia_id = c.id GROUP BY 1 HAVING abs(sum(percentual) - 100) > 0.01) x;
    IF n > 0 THEN RAISE EXCEPTION 'Há % rateio(s) que não somam 100%%.', n; END IF;
    SELECT count(*) INTO n FROM public.folha_funcionarios WHERE competencia_id = c.id;
    IF n = 0 THEN RAISE EXCEPTION 'Importe a folha antes de fechar.'; END IF;
  END IF;
  UPDATE public.folha_competencias SET etapa = _etapa,
    fechada_em = CASE WHEN i_new >= 5 AND i_old < 5 THEN now() WHEN i_new < 5 THEN NULL ELSE fechada_em END,
    fechada_por = CASE WHEN i_new >= 5 AND i_old < 5 THEN auth.uid() WHEN i_new < 5 THEN NULL ELSE fechada_por END,
    encerrada_em = CASE WHEN _etapa = 'encerrada' THEN now() ELSE NULL END,
    observacoes = CASE WHEN i_new < i_old THEN concat_ws(E'\n', observacoes, to_char(now(),'DD/MM/YYYY') || ' reaberta para ' || _etapa || ': ' || _motivo) ELSE observacoes END
  WHERE id = c.id;
END $$;
REVOKE ALL ON FUNCTION public.folha_mudar_etapa(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.folha_mudar_etapa(uuid, text, text) TO authenticated;

-- Nova competência só com a anterior da mesma empresa encerrada.
CREATE OR REPLACE FUNCTION public.tg_folha_nova_competencia() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.competencia := date_trunc('month', NEW.competencia)::date;
  NEW.etapa := 'preparacao';
  IF EXISTS (SELECT 1 FROM public.folha_competencias WHERE empresa = NEW.empresa AND competencia < NEW.competencia AND etapa <> 'encerrada') THEN
    RAISE EXCEPTION 'Encerre a competência anterior da % antes de abrir uma nova.', NEW.empresa;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_folha_nova_competencia() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER folha_nova_comp BEFORE INSERT ON public.folha_competencias FOR EACH ROW EXECUTE FUNCTION public.tg_folha_nova_competencia();

-- Arquivos (folha e comprovantes) no bucket privado folha-documentos.
CREATE POLICY folha_docs_ver ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'folha-documentos' AND public.tem_permissao(auth.uid(), 'folha', 'ver'));
CREATE POLICY folha_docs_enviar ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'folha-documentos' AND public.tem_permissao(auth.uid(), 'folha', 'editar'));