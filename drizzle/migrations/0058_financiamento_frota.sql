-- Financeiro › Financiamento: contratos bancários da frota, cronograma, conciliação e importações.
CREATE TABLE public.fin_credores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE,
  nome text NOT NULL,
  agente_financeiro text,
  programa_repasse text,
  conta_debito text,
  layout jsonb NOT NULL DEFAULT '{}'::jsonb,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.fin_financ_config (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  tol_valor numeric(12,2) NOT NULL DEFAULT 1,
  tol_pct_ajuste numeric(8,5) NOT NULL DEFAULT 0.02,
  tol_dias int NOT NULL DEFAULT 3,
  tol_arredondamento numeric(12,2) NOT NULL DEFAULT 0.05,
  dias_aviso int NOT NULL DEFAULT 7,
  taxa_oportunidade_aa numeric(10,6),
  atualizado_por uuid,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.fin_financiamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  credor_id uuid NOT NULL REFERENCES public.fin_credores(id),
  numero text NOT NULL,
  empresa text REFERENCES public.fin_empresas(codigo),
  filial_id uuid REFERENCES public.filiais(id) ON DELETE SET NULL,
  programa text,
  linha text,
  produto text,
  data_emissao date,
  data_liberacao date,
  vencimento_final date,
  primeiro_encargo date,
  primeira_amortizacao date,
  periodicidade_encargo_meses int,
  valor_bem numeric(14,2),
  entrada numeric(14,2),
  valor_financiado numeric(14,2) NOT NULL CHECK (valor_financiado > 0),
  carencia_meses int,
  amortizacao_meses int,
  qtd_parcelas int,
  sistema text NOT NULL DEFAULT 'SAC' CHECK (sistema IN ('SAC','PRICE')),
  indexador text,
  periodicidade_indexador text,
  custo_financeiro text,
  taxa_agente_aa numeric(10,6),
  taxa_repasse_aa numeric(10,6),
  taxa_total_aa numeric(10,6),
  taxa_extrato_aa numeric(10,6),
  base_dias text NOT NULL DEFAULT 'act' CHECK (base_dias IN ('act','365','360')),
  iof numeric(14,2),
  tac numeric(14,2),
  tarifas numeric(14,2),
  tarifas_extrato numeric(14,2),
  seguros numeric(14,2),
  multa_pct numeric(8,5),
  mora_am_pct numeric(8,5),
  conta_debito text,
  forma_pagamento text,
  saldo_banco numeric(14,2),
  saldo_banco_em date,
  situacao_manual text CHECK (situacao_manual IN ('renegociado')),
  observacoes text,
  primeira_importacao_em timestamptz,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (credor_id, numero)
);
CREATE TABLE public.fin_financ_ativos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contrato_id uuid NOT NULL REFERENCES public.fin_financiamentos(id) ON DELETE CASCADE,
  tipo text CHECK (tipo IN ('leve','van','onibus')),
  descricao text,
  marca text,
  modelo text,
  ano_fabricacao text,
  ano_modelo text,
  chassi text,
  placa text,
  placa_norm text,
  renavam text,
  nota_fiscal text,
  valor_unitario numeric(14,2),
  carroceria text,
  alienacao_fiduciaria boolean NOT NULL DEFAULT true,
  gravame boolean NOT NULL DEFAULT false,
  crv_status text,
  veiculo_id uuid REFERENCES public.manut_veiculos(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fin_financ_ativos_contrato ON public.fin_financ_ativos (contrato_id);
CREATE TABLE public.fin_financ_parcelas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contrato_id uuid NOT NULL REFERENCES public.fin_financiamentos(id) ON DELETE CASCADE,
  numero int NOT NULL,
  vencimento date NOT NULL,
  data_efetiva date,
  dias int,
  principal numeric(14,2) NOT NULL DEFAULT 0,
  juros_agente numeric(14,2) NOT NULL DEFAULT 0,
  juros_repasse numeric(14,2) NOT NULL DEFAULT 0,
  juros numeric(14,2) NOT NULL DEFAULT 0,
  encargos numeric(14,2) NOT NULL DEFAULT 0,
  total numeric(14,2) NOT NULL DEFAULT 0,
  saldo_apos numeric(14,2),
  status text NOT NULL DEFAULT 'a_vencer' CHECK (status IN ('a_vencer','paga','vencida','parcial','renegociada')),
  data_pagamento date,
  valor_liquidado numeric(14,2),
  multiplas_amortizacoes boolean NOT NULL DEFAULT false,
  conciliacao text NOT NULL DEFAULT 'pendente' CHECK (conciliacao IN ('conciliado','ajuste','divergente','pendente')),
  fonte text NOT NULL DEFAULT 'extrato' CHECK (fonte IN ('extrato','calculado','manual')),
  importacao_id uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (contrato_id, numero)
);
CREATE TABLE public.fin_financ_pagamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contrato_id uuid NOT NULL REFERENCES public.fin_financiamentos(id) ON DELETE CASCADE,
  parcela_id uuid REFERENCES public.fin_financ_parcelas(id) ON DELETE SET NULL,
  tipo text NOT NULL DEFAULT 'parcela' CHECK (tipo IN ('parcela','amortizacao_extra','tarifa','quitacao')),
  data date NOT NULL,
  valor numeric(14,2) NOT NULL CHECK (valor > 0),
  origem text NOT NULL DEFAULT 'extrato' CHECK (origem IN ('extrato','debito_automatico','boleto','transferencia','manual')),
  conta text,
  observacao text,
  importacao_id uuid,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX fin_financ_pagamentos_extrato ON public.fin_financ_pagamentos (parcela_id, data, valor) WHERE origem = 'extrato';
CREATE TABLE public.fin_financ_garantias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contrato_id uuid NOT NULL REFERENCES public.fin_financiamentos(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('alienacao_fiduciaria','aval','coobrigado','outra')),
  descricao text,
  nome text,
  documento text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.fin_financ_importacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text CHECK (tipo IN ('contrato','extrato')),
  arquivo_nome text NOT NULL,
  arquivo_path text,
  hash text NOT NULL,
  credor_id uuid REFERENCES public.fin_credores(id),
  contrato_id uuid REFERENCES public.fin_financiamentos(id) ON DELETE SET NULL,
  contrato_numero text,
  periodo_ref date,
  leitor text,
  status text NOT NULL DEFAULT 'lido' CHECK (status IN ('lido','confirmado','erro','descartado')),
  leitura jsonb,
  log jsonb NOT NULL DEFAULT '[]'::jsonb,
  erro text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmado_por uuid,
  confirmado_em timestamptz
);
CREATE UNIQUE INDEX fin_financ_importacoes_hash ON public.fin_financ_importacoes (hash) WHERE status IN ('lido','confirmado');
CREATE UNIQUE INDEX fin_financ_importacoes_chave ON public.fin_financ_importacoes (credor_id, contrato_numero, tipo, periodo_ref) WHERE status = 'confirmado';
CREATE TABLE public.fin_financ_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contrato_id uuid NOT NULL REFERENCES public.fin_financiamentos(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('contrato','extrato','nota_fiscal','apolice','crv','outro')),
  nome text NOT NULL,
  arquivo_path text NOT NULL,
  versao int NOT NULL DEFAULT 1,
  importacao_id uuid REFERENCES public.fin_financ_importacoes(id) ON DELETE SET NULL,
  enviado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.fin_financ_correcoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  importacao_id uuid REFERENCES public.fin_financ_importacoes(id) ON DELETE CASCADE,
  contrato_id uuid REFERENCES public.fin_financiamentos(id) ON DELETE CASCADE,
  campo text NOT NULL,
  valor_lido text,
  valor_corrigido text,
  usuario uuid DEFAULT auth.uid(),
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.fin_financ_divergencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contrato_id uuid NOT NULL REFERENCES public.fin_financiamentos(id) ON DELETE CASCADE,
  parcela_ref int NOT NULL DEFAULT 0,
  tipo text NOT NULL,
  esperado numeric(14,2),
  encontrado numeric(14,4),
  tolerancia numeric(14,4),
  motivo text,
  acao_sugerida text,
  status text NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','resolvida','ignorada')),
  acao text,
  justificativa text,
  responsavel text,
  prazo date,
  resolvido_por uuid,
  resolvido_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX fin_financ_divergencias_aberta ON public.fin_financ_divergencias (contrato_id, tipo, parcela_ref) WHERE status = 'aberta';
CREATE TABLE public.fin_financ_alertas (
  chave text PRIMARY KEY,
  contrato_id uuid REFERENCES public.fin_financiamentos(id) ON DELETE CASCADE,
  regra text NOT NULL,
  responsavel text,
  prazo date,
  status text NOT NULL DEFAULT 'em_tratativa' CHECK (status IN ('em_tratativa','resolvido')),
  nota text,
  atualizado_por uuid,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.fin_financ_eventos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contrato_id uuid NOT NULL REFERENCES public.fin_financiamentos(id) ON DELETE CASCADE,
  tipo text NOT NULL,
  descricao text NOT NULL,
  dados jsonb,
  usuario uuid DEFAULT auth.uid(),
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fin_financ_eventos_contrato ON public.fin_financ_eventos (contrato_id, criado_em DESC);

GRANT SELECT ON public.fin_credores, public.fin_financ_config, public.fin_financ_eventos, public.fin_financ_correcoes TO authenticated;
GRANT INSERT, UPDATE ON public.fin_credores, public.fin_financ_config TO authenticated;
GRANT INSERT ON public.fin_financ_correcoes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fin_financiamentos, public.fin_financ_ativos, public.fin_financ_parcelas, public.fin_financ_pagamentos, public.fin_financ_garantias, public.fin_financ_importacoes, public.fin_financ_documentos, public.fin_financ_divergencias, public.fin_financ_alertas TO authenticated;
GRANT ALL ON public.fin_credores, public.fin_financ_config, public.fin_financiamentos, public.fin_financ_ativos, public.fin_financ_parcelas, public.fin_financ_pagamentos, public.fin_financ_garantias, public.fin_financ_importacoes, public.fin_financ_documentos, public.fin_financ_correcoes, public.fin_financ_divergencias, public.fin_financ_alertas, public.fin_financ_eventos TO service_role;

ALTER TABLE public.fin_credores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_financ_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_financiamentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_financ_ativos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_financ_parcelas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_financ_pagamentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_financ_garantias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_financ_importacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_financ_documentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_financ_correcoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_financ_divergencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_financ_alertas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_financ_eventos ENABLE ROW LEVEL SECURITY;

-- Leitura = ver; operação financeira = editar/excluir; administração (bancos, tolerâncias) = aprovar.
CREATE POLICY fin_credores_ver ON public.fin_credores FOR SELECT TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financiamento', 'ver')));
CREATE POLICY fin_credores_ins ON public.fin_credores FOR INSERT TO authenticated WITH CHECK ((SELECT public.tem_permissao(auth.uid(), 'financiamento', 'editar')));
CREATE POLICY fin_credores_upd ON public.fin_credores FOR UPDATE TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financiamento', 'editar'))) WITH CHECK ((SELECT public.tem_permissao(auth.uid(), 'financiamento', 'editar')));
CREATE POLICY fin_fconfig_ver ON public.fin_financ_config FOR SELECT TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financiamento', 'ver')));
CREATE POLICY fin_fconfig_upd ON public.fin_financ_config FOR UPDATE TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financiamento', 'aprovar'))) WITH CHECK ((SELECT public.tem_permissao(auth.uid(), 'financiamento', 'aprovar')));
CREATE POLICY fin_fconfig_ins ON public.fin_financ_config FOR INSERT TO authenticated WITH CHECK ((SELECT public.tem_permissao(auth.uid(), 'financiamento', 'aprovar')));
CREATE POLICY fin_fcorr_ver ON public.fin_financ_correcoes FOR SELECT TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financiamento', 'ver')));
CREATE POLICY fin_fcorr_ins ON public.fin_financ_correcoes FOR INSERT TO authenticated WITH CHECK ((SELECT public.tem_permissao(auth.uid(), 'financiamento', 'editar')) AND usuario = auth.uid());
CREATE POLICY fin_feventos_ver ON public.fin_financ_eventos FOR SELECT TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), 'financiamento', 'ver')));

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['fin_financiamentos','fin_financ_ativos','fin_financ_parcelas','fin_financ_pagamentos','fin_financ_garantias','fin_financ_importacoes','fin_financ_documentos','fin_financ_divergencias','fin_financ_alertas'] LOOP
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), ''financiamento'', ''ver'')))', t || '_ver', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK ((SELECT public.tem_permissao(auth.uid(), ''financiamento'', ''editar'')))', t || '_ins', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), ''financiamento'', ''editar''))) WITH CHECK ((SELECT public.tem_permissao(auth.uid(), ''financiamento'', ''editar'')))', t || '_upd', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING ((SELECT public.tem_permissao(auth.uid(), ''financiamento'', ''excluir'')))', t || '_del', t);
  END LOOP;
END $$;

-- Linha do tempo: só funções do próprio banco gravam eventos.
CREATE OR REPLACE FUNCTION public.fin_financ_evento(_contrato uuid, _tipo text, _descricao text, _dados jsonb DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.tem_permissao(auth.uid(), 'financiamento', 'editar') THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  INSERT INTO public.fin_financ_eventos (contrato_id, tipo, descricao, dados, usuario) VALUES (_contrato, _tipo, _descricao, _dados, auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.fin_financ_evento(uuid, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fin_financ_evento(uuid, text, text, jsonb) TO authenticated;

-- Histórico de alterações do contrato (campo a campo).
CREATE OR REPLACE FUNCTION public.tg_fin_financiamentos_log() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _old jsonb; _new jsonb; _dif jsonb := '{}'::jsonb; k text;
BEGIN
  NEW.updated_at := now();
  -- Na própria transação que criou o contrato (importação) não há "alteração" a registrar.
  IF OLD.created_at = now() THEN RETURN NEW; END IF;
  _old := to_jsonb(OLD) - 'updated_at'; _new := to_jsonb(NEW) - 'updated_at';
  FOR k IN SELECT jsonb_object_keys(_new) LOOP
    IF _old -> k IS DISTINCT FROM _new -> k THEN _dif := _dif || jsonb_build_object(k, jsonb_build_object('de', _old -> k, 'para', _new -> k)); END IF;
  END LOOP;
  IF _dif <> '{}'::jsonb THEN
    INSERT INTO public.fin_financ_eventos (contrato_id, tipo, descricao, dados, usuario)
    VALUES (NEW.id, 'alteracao', 'Contrato alterado: ' || (SELECT string_agg(x, ', ') FROM jsonb_object_keys(_dif) x), _dif, auth.uid());
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_fin_financiamentos_log() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER fin_financiamentos_log BEFORE UPDATE ON public.fin_financiamentos FOR EACH ROW EXECUTE FUNCTION public.tg_fin_financiamentos_log();

-- Placa no padrão do sistema (sem "-") e registro de alterações do bem.
CREATE OR REPLACE FUNCTION public.tg_fin_financ_ativos() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.placa := NULLIF(upper(regexp_replace(coalesce(NEW.placa, ''), '[^A-Za-z0-9]', '', 'g')), '');
  NEW.placa_norm := NEW.placa;
  NEW.chassi := NULLIF(upper(regexp_replace(coalesce(NEW.chassi, ''), '\s', '', 'g')), '');
  NEW.updated_at := now();
  IF TG_OP = 'UPDATE' AND (OLD.placa, OLD.chassi, OLD.nota_fiscal, OLD.veiculo_id) IS DISTINCT FROM (NEW.placa, NEW.chassi, NEW.nota_fiscal, NEW.veiculo_id) THEN
    INSERT INTO public.fin_financ_eventos (contrato_id, tipo, descricao, dados, usuario)
    VALUES (NEW.contrato_id, 'ativo', 'Bem atualizado: ' || coalesce(NEW.descricao, NEW.modelo, 'ativo'),
      jsonb_build_object('placa', NEW.placa, 'chassi', NEW.chassi, 'nota_fiscal', NEW.nota_fiscal, 'veiculo_id', NEW.veiculo_id), auth.uid());
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_fin_financ_ativos() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER fin_financ_ativos_padrao BEFORE INSERT OR UPDATE ON public.fin_financ_ativos FOR EACH ROW EXECUTE FUNCTION public.tg_fin_financ_ativos();

-- Divergência: carimba quem resolveu, exige justificativa para ignorar e registra na linha do tempo.
CREATE OR REPLACE FUNCTION public.tg_fin_financ_divergencias() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  IF TG_OP = 'UPDATE' AND OLD.status = 'aberta' AND NEW.status <> 'aberta' THEN
    IF NEW.status = 'ignorada' AND coalesce(trim(NEW.justificativa), '') = '' THEN RAISE EXCEPTION 'Informe a justificativa para ignorar a divergência.'; END IF;
    NEW.resolvido_por := auth.uid(); NEW.resolvido_em := now();
    INSERT INTO public.fin_financ_eventos (contrato_id, tipo, descricao, dados, usuario)
    VALUES (NEW.contrato_id, 'divergencia', 'Divergência ' || NEW.tipo || CASE WHEN NEW.parcela_ref > 0 THEN ' (parcela ' || NEW.parcela_ref || ')' ELSE '' END || ' ' || NEW.status || coalesce(': ' || NEW.acao, ''),
      jsonb_build_object('acao', NEW.acao, 'justificativa', NEW.justificativa), auth.uid());
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_fin_financ_divergencias() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER fin_financ_divergencias_carimbo BEFORE UPDATE ON public.fin_financ_divergencias FOR EACH ROW EXECUTE FUNCTION public.tg_fin_financ_divergencias();

-- Nenhuma parcela paga sem pagamento vinculado (checado ao fim da transação).
CREATE OR REPLACE FUNCTION public.tg_fin_parcela_paga_tem_pagamento() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'paga' AND NOT EXISTS (SELECT 1 FROM public.fin_financ_pagamentos g WHERE g.parcela_id = NEW.id) THEN
    RAISE EXCEPTION 'A parcela % só pode ficar paga com um pagamento vinculado.', NEW.numero;
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.tg_fin_parcela_paga_tem_pagamento() FROM PUBLIC, anon, authenticated;
CREATE CONSTRAINT TRIGGER fin_parcela_paga_tem_pagamento AFTER INSERT OR UPDATE ON public.fin_financ_parcelas
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.tg_fin_parcela_paga_tem_pagamento();

-- Confirma uma importação revisada: grava/atualiza contrato, bens, garantias, cronograma, pagamentos, divergências e log — tudo ou nada.
CREATE OR REPLACE FUNCTION public.fin_financ_confirmar_importacao(_importacao uuid, _p jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  _imp public.fin_financ_importacoes; _credor uuid; _contrato uuid; _c jsonb := _p -> 'contrato'; _existe boolean;
  _novo boolean := (_p ->> 'tipo') = 'contrato'; _x jsonb; _parc uuid; _n int; _cred jsonb := _p -> 'credor';
BEGIN
  IF NOT public.tem_permissao(auth.uid(), 'financiamento', 'editar') THEN RAISE EXCEPTION 'Sem permissão para importar financiamentos.'; END IF;
  SELECT * INTO _imp FROM public.fin_financ_importacoes WHERE id = _importacao FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Importação não encontrada.'; END IF;
  IF _imp.status <> 'lido' THEN RAISE EXCEPTION 'Esta importação já foi %.', _imp.status; END IF;
  IF coalesce(_c ->> 'numero', '') = '' THEN RAISE EXCEPTION 'Informe o número do contrato.'; END IF;
  IF coalesce((_c ->> 'valor_financiado')::numeric, 0) <= 0 THEN RAISE EXCEPTION 'Informe o valor financiado.'; END IF;

  INSERT INTO public.fin_credores (codigo, nome, agente_financeiro, programa_repasse)
  VALUES (_cred ->> 'codigo', _cred ->> 'nome', _cred ->> 'agente', _cred ->> 'programa')
  ON CONFLICT (codigo) DO UPDATE SET programa_repasse = coalesce(fin_credores.programa_repasse, EXCLUDED.programa_repasse)
  RETURNING id INTO _credor;

  SELECT id INTO _contrato FROM public.fin_financiamentos WHERE credor_id = _credor AND numero = _c ->> 'numero';
  _existe := _contrato IS NOT NULL;
  IF NOT _existe THEN
    INSERT INTO public.fin_financiamentos (credor_id, numero, valor_financiado, primeira_importacao_em) VALUES (_credor, _c ->> 'numero', (_c ->> 'valor_financiado')::numeric, now()) RETURNING id INTO _contrato;
  END IF;
  -- Contrato (CCB) manda nos termos; extrato só completa o que falta e atualiza saldo/taxa/tarifas do banco.
  UPDATE public.fin_financiamentos f SET
    empresa = CASE WHEN _novo THEN coalesce(_p ->> 'empresa', f.empresa) ELSE coalesce(f.empresa, _p ->> 'empresa') END,
    programa = CASE WHEN _novo THEN coalesce(_c ->> 'programa', f.programa) ELSE coalesce(f.programa, _c ->> 'programa') END,
    linha = CASE WHEN _novo THEN coalesce(_c ->> 'linha', f.linha) ELSE coalesce(f.linha, _c ->> 'linha') END,
    produto = coalesce(f.produto, _c ->> 'produto'),
    data_emissao = CASE WHEN _novo THEN coalesce((_c ->> 'data_emissao')::date, f.data_emissao) ELSE coalesce(f.data_emissao, (_c ->> 'data_emissao')::date) END,
    data_liberacao = coalesce(f.data_liberacao, (_c ->> 'data_liberacao')::date),
    vencimento_final = coalesce((_c ->> 'vencimento_final')::date, f.vencimento_final),
    primeiro_encargo = coalesce(f.primeiro_encargo, (_c ->> 'primeiro_encargo')::date),
    primeira_amortizacao = coalesce(f.primeira_amortizacao, (_c ->> 'primeira_amortizacao')::date),
    periodicidade_encargo_meses = coalesce(f.periodicidade_encargo_meses, (_c ->> 'periodicidade_encargo_meses')::int),
    valor_bem = CASE WHEN _novo THEN coalesce((_c ->> 'valor_bem')::numeric, f.valor_bem) ELSE coalesce(f.valor_bem, (_c ->> 'valor_bem')::numeric) END,
    entrada = CASE WHEN _novo THEN coalesce((_c ->> 'entrada')::numeric, f.entrada) ELSE coalesce(f.entrada, (_c ->> 'entrada')::numeric) END,
    valor_financiado = CASE WHEN _novo THEN (_c ->> 'valor_financiado')::numeric ELSE f.valor_financiado END,
    carencia_meses = CASE WHEN _novo THEN coalesce((_c ->> 'carencia_meses')::int, f.carencia_meses) ELSE coalesce(f.carencia_meses, (_c ->> 'carencia_meses')::int) END,
    amortizacao_meses = CASE WHEN _novo THEN coalesce((_c ->> 'amortizacao_meses')::int, f.amortizacao_meses) ELSE coalesce(f.amortizacao_meses, (_c ->> 'amortizacao_meses')::int) END,
    qtd_parcelas = CASE WHEN _novo THEN coalesce((_c ->> 'qtd_parcelas')::int, f.qtd_parcelas) ELSE coalesce(f.qtd_parcelas, (_c ->> 'qtd_parcelas')::int) END,
    sistema = CASE WHEN _novo THEN coalesce(_c ->> 'sistema', f.sistema) ELSE f.sistema END,
    indexador = CASE WHEN _novo THEN coalesce(_c ->> 'indexador', f.indexador) ELSE coalesce(f.indexador, _c ->> 'indexador') END,
    custo_financeiro = CASE WHEN _novo THEN coalesce(_c ->> 'custo_financeiro', f.custo_financeiro) ELSE coalesce(f.custo_financeiro, _c ->> 'custo_financeiro') END,
    taxa_agente_aa = CASE WHEN _novo THEN coalesce((_c ->> 'taxa_agente_aa')::numeric, f.taxa_agente_aa) ELSE coalesce(f.taxa_agente_aa, (_c ->> 'taxa_agente_aa')::numeric) END,
    taxa_repasse_aa = CASE WHEN _novo THEN coalesce((_c ->> 'taxa_repasse_aa')::numeric, f.taxa_repasse_aa) ELSE coalesce(f.taxa_repasse_aa, (_c ->> 'taxa_repasse_aa')::numeric) END,
    taxa_total_aa = CASE WHEN _novo THEN coalesce((_c ->> 'taxa_total_aa')::numeric, f.taxa_total_aa) ELSE coalesce(f.taxa_total_aa, (_c ->> 'taxa_total_aa')::numeric) END,
    taxa_extrato_aa = CASE WHEN _novo THEN f.taxa_extrato_aa ELSE coalesce((_c ->> 'taxa_total_aa')::numeric, f.taxa_extrato_aa) END,
    base_dias = coalesce(_c ->> 'base_dias', f.base_dias),
    iof = CASE WHEN _novo THEN coalesce((_c ->> 'iof')::numeric, f.iof) ELSE coalesce(f.iof, (_c ->> 'iof')::numeric) END,
    tac = CASE WHEN _novo THEN coalesce((_c ->> 'tac')::numeric, f.tac) ELSE coalesce(f.tac, (_c ->> 'tac')::numeric) END,
    tarifas = CASE WHEN _novo THEN coalesce((_c ->> 'tarifas')::numeric, f.tarifas) ELSE f.tarifas END,
    tarifas_extrato = CASE WHEN _novo THEN f.tarifas_extrato ELSE coalesce((_p ->> 'tarifas_extrato')::numeric, f.tarifas_extrato) END,
    multa_pct = coalesce((_c ->> 'multa_pct')::numeric, f.multa_pct),
    mora_am_pct = coalesce((_c ->> 'mora_am_pct')::numeric, f.mora_am_pct),
    conta_debito = coalesce(_c ->> 'conta_debito', f.conta_debito),
    forma_pagamento = coalesce(_c ->> 'forma_pagamento', f.forma_pagamento),
    saldo_banco = CASE WHEN (_c ->> 'saldo_banco') IS NOT NULL AND ((_c ->> 'saldo_banco_em')::date >= f.saldo_banco_em OR f.saldo_banco_em IS NULL) THEN (_c ->> 'saldo_banco')::numeric ELSE f.saldo_banco END,
    saldo_banco_em = CASE WHEN (_c ->> 'saldo_banco') IS NOT NULL AND ((_c ->> 'saldo_banco_em')::date >= f.saldo_banco_em OR f.saldo_banco_em IS NULL) THEN (_c ->> 'saldo_banco_em')::date ELSE f.saldo_banco_em END
  WHERE f.id = _contrato;

  -- Bens: cada unidade vira uma linha (para receber placa/chassi/NF). Só entram se o contrato ainda não tem bens.
  IF NOT EXISTS (SELECT 1 FROM public.fin_financ_ativos WHERE contrato_id = _contrato) THEN
    FOR _x IN SELECT * FROM jsonb_array_elements(coalesce(_p -> 'ativos', '[]'::jsonb)) LOOP
      INSERT INTO public.fin_financ_ativos (contrato_id, tipo, descricao, marca, modelo, ano_fabricacao, ano_modelo, chassi, placa, renavam, nota_fiscal, valor_unitario, carroceria, alienacao_fiduciaria, gravame, veiculo_id)
      VALUES (_contrato, _x ->> 'tipo', _x ->> 'descricao', _x ->> 'marca', _x ->> 'modelo', _x ->> 'ano_fabricacao', _x ->> 'ano_modelo', _x ->> 'chassi', _x ->> 'placa', _x ->> 'renavam', _x ->> 'nota_fiscal',
        (_x ->> 'valor_unitario')::numeric, _x ->> 'carroceria', coalesce((_x ->> 'alienacao_fiduciaria')::boolean, true), coalesce((_x ->> 'gravame')::boolean, false), (_x ->> 'veiculo_id')::uuid);
    END LOOP;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.fin_financ_garantias WHERE contrato_id = _contrato) THEN
    INSERT INTO public.fin_financ_garantias (contrato_id, tipo, descricao, nome, documento)
    SELECT _contrato, g ->> 'tipo', g ->> 'descricao', g ->> 'nome', g ->> 'documento' FROM jsonb_array_elements(coalesce(_p -> 'garantias', '[]'::jsonb)) g;
  END IF;

  -- Cronograma: extrato substitui o calculado; parcela calculada nunca sobrescreve a do extrato.
  FOR _x IN SELECT * FROM jsonb_array_elements(coalesce(_p -> 'parcelas', '[]'::jsonb)) LOOP
    INSERT INTO public.fin_financ_parcelas AS t (contrato_id, numero, vencimento, dias, principal, juros_agente, juros_repasse, juros, encargos, total, saldo_apos, status, data_pagamento, valor_liquidado, multiplas_amortizacoes, conciliacao, fonte, importacao_id)
    VALUES (_contrato, (_x ->> 'numero')::int, (_x ->> 'vencimento')::date, (_x ->> 'dias')::int, coalesce((_x ->> 'principal')::numeric, 0), coalesce((_x ->> 'juros_agente')::numeric, 0), coalesce((_x ->> 'juros_repasse')::numeric, 0),
      coalesce((_x ->> 'juros')::numeric, 0), coalesce((_x ->> 'encargos')::numeric, 0), coalesce((_x ->> 'total')::numeric, 0), (_x ->> 'saldo_apos')::numeric, coalesce(_x ->> 'status', 'a_vencer'),
      (_x ->> 'data_pagamento')::date, (_x ->> 'valor_liquidado')::numeric, coalesce((_x ->> 'multiplas_amortizacoes')::boolean, false), coalesce(_x ->> 'conciliacao', 'pendente'), coalesce(_x ->> 'fonte', 'extrato'), _importacao)
    ON CONFLICT (contrato_id, numero) DO UPDATE SET
      vencimento = EXCLUDED.vencimento, dias = EXCLUDED.dias, principal = EXCLUDED.principal, juros_agente = EXCLUDED.juros_agente, juros_repasse = EXCLUDED.juros_repasse, juros = EXCLUDED.juros,
      encargos = EXCLUDED.encargos, total = EXCLUDED.total, saldo_apos = EXCLUDED.saldo_apos, status = EXCLUDED.status, data_pagamento = coalesce(EXCLUDED.data_pagamento, t.data_pagamento),
      valor_liquidado = coalesce(EXCLUDED.valor_liquidado, t.valor_liquidado), multiplas_amortizacoes = EXCLUDED.multiplas_amortizacoes, conciliacao = EXCLUDED.conciliacao, fonte = EXCLUDED.fonte,
      importacao_id = EXCLUDED.importacao_id, updated_at = now()
    WHERE t.fonte <> 'extrato' OR EXCLUDED.fonte = 'extrato'
    RETURNING id INTO _parc;
    IF _parc IS NOT NULL AND coalesce((_x ->> 'valor_liquidado')::numeric, 0) > 0 AND (_x ->> 'status') = 'paga' THEN
      INSERT INTO public.fin_financ_pagamentos (contrato_id, parcela_id, tipo, data, valor, origem, importacao_id)
      VALUES (_contrato, _parc, 'parcela', coalesce((_x ->> 'data_pagamento')::date, (_x ->> 'vencimento')::date), (_x ->> 'valor_liquidado')::numeric, 'extrato', _importacao)
      ON CONFLICT (parcela_id, data, valor) WHERE origem = 'extrato' DO NOTHING;
    END IF;
    _parc := NULL;
  END LOOP;

  -- Divergências: abre/atualiza as encontradas; as abertas que sumiram nesta leitura ficam resolvidas.
  FOR _x IN SELECT * FROM jsonb_array_elements(coalesce(_p -> 'divergencias', '[]'::jsonb)) LOOP
    INSERT INTO public.fin_financ_divergencias (contrato_id, parcela_ref, tipo, esperado, encontrado, tolerancia, motivo, acao_sugerida)
    VALUES (_contrato, coalesce((_x ->> 'parcela')::int, 0), _x ->> 'tipo', (_x ->> 'esperado')::numeric, (_x ->> 'encontrado')::numeric, (_x ->> 'tolerancia')::numeric, _x ->> 'motivo', _x ->> 'acao_sugerida')
    ON CONFLICT (contrato_id, tipo, parcela_ref) WHERE status = 'aberta' DO UPDATE SET esperado = EXCLUDED.esperado, encontrado = EXCLUDED.encontrado, motivo = EXCLUDED.motivo, updated_at = now();
  END LOOP;
  UPDATE public.fin_financ_divergencias d SET status = 'resolvida', acao = 'reimportacao', justificativa = 'Não aparece mais após a importação de ' || _imp.arquivo_nome
  WHERE d.contrato_id = _contrato AND d.status = 'aberta' AND (_p ? 'divergencias')
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_p -> 'divergencias') n WHERE n ->> 'tipo' = d.tipo AND coalesce((n ->> 'parcela')::int, 0) = d.parcela_ref);

  INSERT INTO public.fin_financ_correcoes (importacao_id, contrato_id, campo, valor_lido, valor_corrigido, usuario)
  SELECT _importacao, _contrato, x ->> 'campo', x ->> 'valor_lido', x ->> 'valor_corrigido', auth.uid() FROM jsonb_array_elements(coalesce(_p -> 'correcoes', '[]'::jsonb)) x;

  SELECT count(*) + 1 INTO _n FROM public.fin_financ_documentos WHERE contrato_id = _contrato AND tipo = coalesce(_imp.tipo, _p ->> 'tipo');
  IF _imp.arquivo_path IS NOT NULL THEN
    INSERT INTO public.fin_financ_documentos (contrato_id, tipo, nome, arquivo_path, versao, importacao_id) VALUES (_contrato, _p ->> 'tipo', _imp.arquivo_nome, _imp.arquivo_path, _n, _importacao);
  END IF;

  UPDATE public.fin_financ_importacoes SET status = 'confirmado', tipo = _p ->> 'tipo', credor_id = _credor, contrato_id = _contrato, contrato_numero = _c ->> 'numero',
    periodo_ref = (_p ->> 'periodo_ref')::date, confirmado_por = auth.uid(), confirmado_em = now(),
    log = log || jsonb_build_array(jsonb_build_object('em', now(), 'evento', 'confirmado', 'correcoes', jsonb_array_length(coalesce(_p -> 'correcoes', '[]'::jsonb))))
  WHERE id = _importacao;

  -- Aprendizado do layout por banco: quantas confirmações e quais campos costumam ser corrigidos.
  UPDATE public.fin_credores SET layout = jsonb_build_object(
      'leitor', coalesce(_p ->> 'leitor', layout ->> 'leitor'),
      'confirmacoes', coalesce((layout ->> 'confirmacoes')::int, 0) + 1,
      'corrigidos', coalesce(layout -> 'corrigidos', '{}'::jsonb) || coalesce((
        SELECT jsonb_object_agg(c ->> 'campo', coalesce((layout -> 'corrigidos' ->> (c ->> 'campo'))::int, 0) + 1)
        FROM jsonb_array_elements(coalesce(_p -> 'correcoes', '[]'::jsonb)) c), '{}'::jsonb),
      'ultima', now())
  WHERE id = _credor;

  PERFORM public.fin_financ_evento(_contrato, 'importacao',
    CASE WHEN _novo THEN 'Contrato importado' ELSE 'Extrato importado' END || ' — ' || _imp.arquivo_nome
      || CASE WHEN jsonb_array_length(coalesce(_p -> 'correcoes', '[]'::jsonb)) > 0 THEN ' (' || jsonb_array_length(_p -> 'correcoes') || ' campo(s) corrigido(s))' ELSE '' END,
    jsonb_build_object('importacao', _importacao, 'parcelas', jsonb_array_length(coalesce(_p -> 'parcelas', '[]'::jsonb))));
  RETURN _contrato;
END $$;
REVOKE ALL ON FUNCTION public.fin_financ_confirmar_importacao(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fin_financ_confirmar_importacao(uuid, jsonb) TO authenticated;

-- Arquivos (contratos, extratos, NFs, CRV) na pasta privada financiamento-docs.
CREATE POLICY financiamento_docs_ler ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'financiamento-docs' AND public.tem_permissao(auth.uid(), 'financiamento', 'ver'));
CREATE POLICY financiamento_docs_incluir ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'financiamento-docs' AND public.tem_permissao(auth.uid(), 'financiamento', 'editar'));
CREATE POLICY financiamento_docs_excluir ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'financiamento-docs' AND public.tem_permissao(auth.uid(), 'financiamento', 'excluir'));

INSERT INTO public.fin_financ_config (id, taxa_oportunidade_aa) VALUES (1, 0.14) ON CONFLICT DO NOTHING;
INSERT INTO public.fin_credores (codigo, nome, agente_financeiro, programa_repasse) VALUES
  ('ITAU', 'Itaú Unibanco', 'Itaú Unibanco S.A.', 'BNDES/FINAME'),
  ('BRADESCO', 'Bradesco', 'Banco Bradesco S.A.', NULL),
  ('SANTANDER', 'Santander', 'Banco Santander S.A.', NULL),
  ('BV', 'Banco BV', 'Banco Votorantim S.A.', NULL),
  ('CNH', 'Banco CNH Industrial Capital (Iveco Capital)', 'Banco CNH Industrial Capital S.A.', NULL)
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO public.permissoes_perfil (role, modulo, ver, editar, excluir, aprovar)
SELECT DISTINCT role, 'financiamento', role = 'gerente_geral', role = 'gerente_geral', role = 'gerente_geral', role = 'gerente_geral'
FROM public.permissoes_perfil
ON CONFLICT DO NOTHING;