CREATE TABLE public.robo_integrity_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  tabela text NOT NULL,
  tipo_sinal text NOT NULL CHECK (tipo_sinal IN ('registro_orfao','duplicidade','campo_nulo_critico','valor_fora_dominio','divergencia_entre_tabelas','consulta_lenta','tabela_sem_uso','crescimento_anormal','indice_ausente_suspeito','inconsistencia_status')),
  ativa boolean NOT NULL DEFAULT true,
  sql_logico text,
  parametros jsonb NOT NULL DEFAULT '{}',
  limiar numeric,
  severidade int NOT NULL DEFAULT 3 CHECK (severidade BETWEEN 1 AND 5),
  limite_amostra int NOT NULL DEFAULT 50000 CHECK (limite_amostra BETWEEN 1 AND 50000),
  ultima_execucao timestamptz,
  ultima_duracao_ms int,
  ultimo_erro text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tipo_sinal, nome)
);
CREATE TABLE public.robo_db_signals (
  id bigserial PRIMARY KEY,
  feature_id uuid REFERENCES public.robo_feature_registry(id) ON DELETE SET NULL,
  regra_id uuid REFERENCES public.robo_integrity_rules(id) ON DELETE SET NULL,
  tabela text NOT NULL,
  tipo_sinal text NOT NULL,
  metrica text,
  valor numeric, baseline numeric, desvio numeric,
  amostra int,
  severidade int NOT NULL DEFAULT 3 CHECK (severidade BETWEEN 1 AND 5),
  evidencia jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto','observando','resolvido','descartado')),
  primeira_ocorrencia timestamptz NOT NULL DEFAULT now(),
  ultima_ocorrencia timestamptz NOT NULL DEFAULT now(),
  resolvido_em timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX robo_sinais_tipo_status ON public.robo_db_signals (tipo_sinal, status);
CREATE INDEX robo_sinais_feature ON public.robo_db_signals (feature_id, criado_em);
CREATE UNIQUE INDEX robo_sinais_aberto_unico ON public.robo_db_signals (tipo_sinal, tabela, coalesce(metrica,'')) WHERE status IN ('aberto','observando');

GRANT SELECT, UPDATE ON public.robo_integrity_rules, public.robo_db_signals TO authenticated;
GRANT ALL ON public.robo_integrity_rules, public.robo_db_signals TO service_role;
GRANT USAGE ON SEQUENCE public.robo_db_signals_id_seq TO service_role;
ALTER TABLE public.robo_integrity_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.robo_db_signals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin le regras" ON public.robo_integrity_rules FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "admin ajusta regras" ON public.robo_integrity_rules FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "admin le sinais" ON public.robo_db_signals FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "admin trata sinais" ON public.robo_db_signals FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

-- Máscara: e-mail a***@dominio.com; demais textos 1º caractere + *** + 2 últimos.
CREATE OR REPLACE FUNCTION public.robo_mascarar(_v text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN _v IS NULL THEN NULL
    WHEN _v ~ '@' THEN left(split_part(_v,'@',1),1) || '***@' || split_part(_v,'@',2)
    WHEN length(_v) <= 3 THEN '***'
    ELSE left(_v,1) || '***' || right(_v,2) END $$;

CREATE OR REPLACE FUNCTION public.robo_feature_da_tabela(_t text) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH m AS (SELECT CASE
      WHEN _t LIKE 'frota_%' THEN 'frota' WHEN _t LIKE 'manut_%' THEN 'manutencao' WHEN _t LIKE 'folha_%' THEN 'folha'
      WHEN _t LIKE 'sgg_%' THEN 'sgg' WHEN _t LIKE 'epi_%' THEN 'epi' WHEN _t LIKE 'fin_financ%' THEN 'financiamento'
      WHEN _t LIKE 'fin_%' THEN 'financeiro' WHEN _t LIKE 'measurement%' OR _t LIKE 'bm_%' THEN 'medicoes'
      WHEN _t LIKE 'contract%' OR _t LIKE 'contrato%' THEN 'contratos' WHEN _t LIKE 'chamado%' OR _t LIKE 'ticket%' THEN 'chamados'
      WHEN _t LIKE 'billing%' THEN 'faturamento' WHEN _t LIKE 'budget%' THEN 'orcamento' WHEN _t LIKE 'escala%' THEN 'escalas'
      WHEN _t IN ('profiles','user_roles','permissoes_perfil','permissoes_usuario','filial_acessos') THEN 'admin'
      ELSE NULL END AS modulo)
  SELECT id FROM (
    SELECT r.id, 0 o FROM public.robo_feature_registry r WHERE _t = ANY(r.tabelas_relacionadas)
    UNION ALL SELECT r.id, CASE WHEN r.rota = '/' || m.modulo THEN 1 ELSE 2 END FROM public.robo_feature_registry r, m WHERE r.modulo = m.modulo
  ) x ORDER BY o LIMIT 1 $$;
REVOKE ALL ON FUNCTION public.robo_feature_da_tabela(text) FROM PUBLIC, anon, authenticated;

-- Executa UMA regra (somente leitura nas tabelas de negócio; grava só em robo_*).
CREATE OR REPLACE FUNCTION public.robo_executar_regra(_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public SET statement_timeout = '30s' AS $$
DECLARE
  r public.robo_integrity_rules; t0 timestamptz := clock_timestamp();
  lim int; col text; q text; hits jsonb := '[]'; h jsonb; tol numeric; v numeric; total numeric; ex jsonb; n int;
  fid uuid; sid bigint; abertos int := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente administradores'; END IF;
  SELECT * INTO r FROM public.robo_integrity_rules WHERE id = _id;
  IF NOT FOUND OR NOT r.ativa THEN RETURN jsonb_build_object('ok', false, 'motivo', 'regra inativa'); END IF;
  lim := LEAST(r.limite_amostra, 50000);
  col := r.parametros->>'coluna';
  BEGIN
    IF r.tipo_sinal = 'registro_orfao' THEN
      q := format('SELECT count(*), (jsonb_agg(jsonb_build_object(''linha'', ref, ''referencia'', public.robo_mascarar(v)) ) FILTER (WHERE rn <= 3)) FROM (SELECT c.ctid::text ref, c.%1$I::text v, row_number() over () rn FROM public.%2$I c WHERE c.%1$I IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.%3$I p WHERE p.%4$I = c.%1$I) LIMIT %5$s) s',
        col, r.tabela, r.parametros->>'pai', r.parametros->>'pai_coluna', lim);
      EXECUTE q INTO v, ex;
      IF v > 0 THEN hits := jsonb_build_array(jsonb_build_object('tabela', r.tabela, 'metrica', col || ' → ' || (r.parametros->>'pai'), 'valor', v, 'amostra', v, 'exemplos', coalesce(ex,'[]'))); END IF;
    ELSIF r.tipo_sinal = 'duplicidade' THEN
      q := format('SELECT count(*), coalesce(sum(n),0), (jsonb_agg(jsonb_build_object(''valor'', public.robo_mascarar(v), ''repeticoes'', n)) FILTER (WHERE rn <= 3)) FROM (SELECT v, n, row_number() over (order by n desc) rn FROM (SELECT lower(trim(%1$I::text)) v, count(*) n FROM (SELECT %1$I FROM public.%2$I WHERE %1$I IS NOT NULL AND trim(%1$I::text) <> '''' LIMIT %3$s) a GROUP BY 1 HAVING count(*) > 1) g) s', col, r.tabela, lim);
      EXECUTE q INTO v, total, ex;
      IF v > 0 THEN hits := jsonb_build_array(jsonb_build_object('tabela', r.tabela, 'metrica', col, 'valor', v, 'amostra', total, 'exemplos', coalesce(ex,'[]'))); END IF;
    ELSIF r.tipo_sinal = 'campo_nulo_critico' THEN
      q := format('SELECT count(*) FILTER (WHERE %1$I IS NULL OR trim(%1$I::text) = ''''), count(*) FROM (SELECT %1$I FROM public.%2$I LIMIT %3$s) a', col, r.tabela, lim);
      EXECUTE q INTO v, total;
      IF total > 0 AND 100.0 * v / total > coalesce(r.limiar, 1) THEN
        hits := jsonb_build_array(jsonb_build_object('tabela', r.tabela, 'metrica', col, 'valor', round(100.0 * v / total, 2), 'baseline', coalesce(r.limiar,1), 'amostra', total, 'exemplos', jsonb_build_array(jsonb_build_object('nulos', v, 'linhas_lidas', total)))); END IF;
    ELSIF r.tipo_sinal IN ('valor_fora_dominio','inconsistencia_status') THEN
      q := format('SELECT count(*), (SELECT jsonb_agg(jsonb_build_object(''valor'', x, ''linhas'', c)) FROM (SELECT %1$I::text x, count(*) c FROM (SELECT %1$I FROM public.%2$I WHERE %1$I IS NOT NULL LIMIT %3$s) b WHERE NOT (%1$I::text = ANY ($1)) GROUP BY 1 ORDER BY 2 DESC LIMIT 3) d) FROM (SELECT %1$I FROM public.%2$I WHERE %1$I IS NOT NULL LIMIT %3$s) a WHERE NOT (%1$I::text = ANY ($1))', col, r.tabela, lim);
      EXECUTE q INTO v, ex USING ARRAY(SELECT jsonb_array_elements_text(r.parametros->'dominio'));
      IF v > 0 THEN hits := jsonb_build_array(jsonb_build_object('tabela', r.tabela, 'metrica', col, 'valor', v, 'amostra', v, 'exemplos', coalesce(ex,'[]'))); END IF;
    ELSIF r.tipo_sinal = 'divergencia_entre_tabelas' THEN
      IF r.sql_logico IS NULL OR r.sql_logico !~* '^\s*select\s' OR r.sql_logico ~ ';' OR r.sql_logico ~* '\m(insert|update|delete|alter|drop|create|grant|revoke|truncate|copy|call|do|execute|set)\M' THEN
        RAISE EXCEPTION 'sql_logico precisa ser um único SELECT (ref, a, b)'; END IF;
      tol := coalesce(r.limiar, 0.01);
      q := format('SELECT count(*), (jsonb_agg(jsonb_build_object(''ref'', public.robo_mascarar(ref::text), ''cabecalho'', a, ''detalhe'', b)) FILTER (WHERE rn <= 3)) FROM (SELECT ref, a, b, row_number() over () rn FROM (SELECT * FROM (%s) base LIMIT %s) z WHERE abs(coalesce(a,0) - coalesce(b,0)) > %s) s', r.sql_logico, lim, tol);
      EXECUTE q INTO v, ex;
      IF v > 0 THEN hits := jsonb_build_array(jsonb_build_object('tabela', r.tabela, 'metrica', r.nome, 'valor', v, 'baseline', tol, 'amostra', v, 'exemplos', coalesce(ex,'[]'))); END IF;
    ELSIF r.tipo_sinal = 'consulta_lenta' THEN
      SELECT count(*), (jsonb_agg(jsonb_build_object('consulta', queryid::text, 'media_ms', round(mean_exec_time), 'execucoes', calls)) FILTER (WHERE rn <= 3))
        INTO v, ex FROM (SELECT queryid, mean_exec_time, calls, row_number() over (order by mean_exec_time desc) rn FROM extensions.pg_stat_statements
          WHERE mean_exec_time > coalesce(r.limiar, 500) AND calls > coalesce((r.parametros->>'min_execucoes')::int, 50) LIMIT 50000) s;
      IF v > 0 THEN hits := jsonb_build_array(jsonb_build_object('tabela', '(banco)', 'metrica', 'media > ' || coalesce(r.limiar,500) || ' ms', 'valor', v, 'baseline', coalesce(r.limiar,500), 'amostra', v, 'exemplos', coalesce(ex,'[]'))); END IF;
    ELSIF r.tipo_sinal = 'tabela_sem_uso' THEN
      SELECT coalesce(jsonb_agg(jsonb_build_object('tabela', relname, 'metrica', 'sem leitura há ' || coalesce(r.limiar,90) || ' dias', 'valor', coalesce(extract(day from now() - greatest(last_seq_scan, last_idx_scan))::int, -1), 'baseline', coalesce(r.limiar,90), 'amostra', n_live_tup,
          'exemplos', jsonb_build_array(jsonb_build_object('ultima_leitura', greatest(last_seq_scan, last_idx_scan), 'linhas', n_live_tup))) ), '[]')
        INTO hits FROM pg_stat_user_tables
        WHERE schemaname = 'public' AND relname NOT LIKE 'robo\_%' AND relname !~ '(historico|_log$|log_|auditoria|eventos|_events$|dispatches|tentativas)'
          AND coalesce(greatest(last_seq_scan, last_idx_scan), '-infinity'::timestamptz) < now() - make_interval(days => coalesce(r.limiar,90)::int);
    ELSIF r.tipo_sinal = 'crescimento_anormal' THEN
      FOR h IN SELECT jsonb_build_object('t', c.table_name, 'c', c.column_name) FROM information_schema.columns c
          JOIN information_schema.tables tb ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name AND tb.table_type = 'BASE TABLE'
          WHERE c.table_schema = 'public' AND c.column_name IN ('created_at','criado_em') AND c.table_name NOT LIKE 'robo\_%' LOOP
        q := format('SELECT count(*) FILTER (WHERE %1$I >= now() - interval ''7 days''), count(*) FILTER (WHERE %1$I < now() - interval ''7 days'') / 4.0 FROM (SELECT %1$I FROM public.%2$I WHERE %1$I >= now() - interval ''35 days'' LIMIT %3$s) a', h->>'c', h->>'t', lim);
        EXECUTE q INTO v, total;
        IF total > 0 AND v >= coalesce((r.parametros->>'minimo')::int, 20) AND v > total * (1 + coalesce(r.limiar, 200) / 100.0) THEN
          hits := hits || jsonb_build_array(jsonb_build_object('tabela', h->>'t', 'metrica', 'semana vs média 4 semanas', 'valor', v, 'baseline', round(total, 1), 'amostra', v, 'exemplos', '[]'::jsonb)); END IF;
      END LOOP;
    ELSE
      RAISE EXCEPTION 'Tipo de verificação ainda não implementado: %', r.tipo_sinal;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    UPDATE public.robo_integrity_rules SET ultima_execucao = now(), ultima_duracao_ms = (extract(epoch from clock_timestamp() - t0) * 1000)::int, ultimo_erro = left(SQLERRM, 300) WHERE id = _id;
    RETURN jsonb_build_object('ok', false, 'erro', SQLERRM);
  END;

  FOR h IN SELECT * FROM jsonb_array_elements(hits) LOOP
    fid := public.robo_feature_da_tabela(h->>'tabela');
    UPDATE public.robo_db_signals SET valor = (h->>'valor')::numeric, baseline = (h->>'baseline')::numeric,
        desvio = CASE WHEN (h->>'baseline')::numeric > 0 THEN round(((h->>'valor')::numeric - (h->>'baseline')::numeric) / (h->>'baseline')::numeric * 100, 1) END,
        amostra = (h->>'amostra')::int, evidencia = evidencia || jsonb_build_object('exemplos', h->'exemplos'), ultima_ocorrencia = now(), feature_id = coalesce(feature_id, fid), regra_id = _id
      WHERE tipo_sinal = r.tipo_sinal AND tabela = h->>'tabela' AND coalesce(metrica,'') = coalesce(h->>'metrica','') AND status IN ('aberto','observando')
      RETURNING id INTO sid;
    IF sid IS NULL THEN
      INSERT INTO public.robo_db_signals (feature_id, regra_id, tabela, tipo_sinal, metrica, valor, baseline, desvio, amostra, severidade, evidencia)
      VALUES (fid, _id, h->>'tabela', r.tipo_sinal, h->>'metrica', (h->>'valor')::numeric, (h->>'baseline')::numeric,
        CASE WHEN (h->>'baseline')::numeric > 0 THEN round(((h->>'valor')::numeric - (h->>'baseline')::numeric) / (h->>'baseline')::numeric * 100, 1) END,
        (h->>'amostra')::int, r.severidade, jsonb_build_object('exemplos', h->'exemplos'));
    END IF;
    sid := NULL; abertos := abertos + 1;
  END LOOP;

  -- Resolução automática: o que esta regra não encontrou mais fica resolvido.
  UPDATE public.robo_db_signals s SET status = 'resolvido', resolvido_em = now()
   WHERE s.regra_id = _id AND s.status IN ('aberto','observando')
     AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(hits) x WHERE x->>'tabela' = s.tabela AND coalesce(x->>'metrica','') = coalesce(s.metrica,''));
  GET DIAGNOSTICS n = ROW_COUNT;
  UPDATE public.robo_integrity_rules SET ultima_execucao = now(), ultima_duracao_ms = (extract(epoch from clock_timestamp() - t0) * 1000)::int, ultimo_erro = NULL WHERE id = _id;
  RETURN jsonb_build_object('ok', true, 'sinais', abertos, 'resolvidos', n);
END $$;
REVOKE ALL ON FUNCTION public.robo_executar_regra(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.robo_executar_regra(uuid) TO authenticated, service_role;

-- Cruzamento banco × comportamento (erros da mesma funcionalidade nos últimos 7 dias).
CREATE OR REPLACE FUNCTION public.robo_cruzar_telemetria() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente administradores'; END IF;
  WITH tel AS (
    SELECT feature_id, count(*) FILTER (WHERE NOT sucesso) erros, count(*) total
    FROM public.robo_telemetry_events WHERE criado_em >= now() - interval '7 days' GROUP BY 1
  ), sb AS (
    SELECT feature_id, jsonb_agg(DISTINCT jsonb_build_object('tipo', tipo_sinal, 'tabela', tabela)) sinais
    FROM public.robo_db_signals WHERE status IN ('aberto','observando') AND feature_id IS NOT NULL GROUP BY 1
  )
  UPDATE public.robo_db_signals s SET
    severidade = CASE WHEN coalesce(t.erros,0) > 0 THEN GREATEST(s.severidade, 4) ELSE s.severidade END,
    evidencia = s.evidencia || jsonb_build_object('sinais_banco', coalesce(sb.sinais,'[]'), 'eventos_erro', coalesce(t.erros,0),
      'taxa_erro', CASE WHEN coalesce(t.total,0) > 0 THEN round(t.erros::numeric / t.total, 4) ELSE 0 END, 'cruzamento', coalesce(t.erros,0) > 0)
  FROM public.robo_db_signals s2 LEFT JOIN tel t ON t.feature_id = s2.feature_id LEFT JOIN sb ON sb.feature_id = s2.feature_id
  WHERE s.id = s2.id AND s.status IN ('aberto','observando');
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.robo_cruzar_telemetria() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.robo_cruzar_telemetria() TO authenticated, service_role;

-- Regras iniciais.
INSERT INTO public.robo_integrity_rules (nome, tabela, tipo_sinal, parametros, severidade)
SELECT 'Órfão ' || t.relname || '.' || a.attname || ' → ' || p.relname, t.relname, 'registro_orfao',
  jsonb_build_object('coluna', a.attname, 'pai', p.relname, 'pai_coluna', pa.attname), 3
FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace
JOIN pg_class p ON p.oid = c.confrelid JOIN pg_namespace pn ON pn.oid = p.relnamespace
JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = c.conkey[1]
JOIN pg_attribute pa ON pa.attrelid = p.oid AND pa.attnum = c.confkey[1]
WHERE c.contype = 'f' AND n.nspname = 'public' AND pn.nspname = 'public' AND array_length(c.conkey,1) = 1 AND t.relname NOT LIKE 'robo\_%'
ON CONFLICT DO NOTHING;
INSERT INTO public.robo_integrity_rules (nome, tabela, tipo_sinal, parametros, limiar, severidade, sql_logico) VALUES
 ('E-mail repetido em perfis', 'profiles', 'duplicidade', '{"coluna":"email"}', NULL, 4, NULL),
 ('CNPJ repetido em filiais', 'filiais', 'duplicidade', '{"coluna":"cnpj"}', NULL, 4, NULL),
 ('Placa repetida na frota', 'manut_veiculos', 'duplicidade', '{"coluna":"placa"}', NULL, 4, NULL),
 ('CPF repetido em colaboradores', 'sgg_colaboradores', 'duplicidade', '{"coluna":"cpf"}', NULL, 4, NULL),
 ('Veículo sem placa', 'manut_veiculos', 'campo_nulo_critico', '{"coluna":"placa"}', 1, 3, NULL),
 ('Colaborador sem CPF', 'sgg_colaboradores', 'campo_nulo_critico', '{"coluna":"cpf"}', 1, 3, NULL),
 ('Medição sem valor bruto', 'measurements', 'campo_nulo_critico', '{"coluna":"valor_bruto"}', 1, 3, NULL),
 ('Funcionário da folha sem líquido', 'folha_funcionarios', 'campo_nulo_critico', '{"coluna":"liquido"}', 1, 3, NULL),
 ('Situação da O.S. fora do previsto', 'manut_os', 'valor_fora_dominio', '{"coluna":"status","dominio":["aberta","em_execucao","concluida","cancelada"]}', NULL, 3, NULL),
 ('Situação da parcela fora do previsto', 'fin_financ_parcelas', 'valor_fora_dominio', '{"coluna":"status","dominio":["a_vencer","paga","vencida","em_atraso","renegociada"]}', NULL, 3, NULL),
 ('Medição: valor bruto × soma dos itens', 'measurements', 'divergencia_entre_tabelas', '{}', 0.01, 3,
   'select m.id as ref, m.valor_bruto as a, sum(i.valor) as b from public.measurements m join public.measurement_items i on i.measurement_id = m.id group by m.id, m.valor_bruto'),
 ('Financiamento: parcelas previstas × cadastradas', 'fin_financiamentos', 'divergencia_entre_tabelas', '{}', 0.01, 3,
   'select f.id as ref, f.qtd_parcelas as a, count(p.id) as b from public.fin_financiamentos f join public.fin_financ_parcelas p on p.financiamento_id = f.id group by f.id, f.qtd_parcelas'),
 ('Consultas lentas (média > 500 ms, > 50 execuções)', '(banco)', 'consulta_lenta', '{"min_execucoes":50}', 500, 3, NULL),
 ('Tabelas sem leitura há mais de 90 dias', '(todas)', 'tabela_sem_uso', '{}', 90, 2, NULL),
 ('Crescimento acima de 200% da média de 4 semanas', '(todas)', 'crescimento_anormal', '{"minimo":20}', 200, 3, NULL)
ON CONFLICT DO NOTHING;