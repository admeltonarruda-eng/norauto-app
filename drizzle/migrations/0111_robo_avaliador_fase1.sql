CREATE TABLE public.robo_feature_registry (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chave text NOT NULL UNIQUE,
  nome text NOT NULL,
  modulo text NOT NULL,
  rota text,
  tipo text NOT NULL DEFAULT 'crud' CHECK (tipo IN ('crud','fluxo','relatorio','integracao','dashboard')),
  criticidade int NOT NULL DEFAULT 3 CHECK (criticidade BETWEEN 1 AND 5),
  dono text,
  tabelas_relacionadas text[] NOT NULL DEFAULT '{}',
  endpoints text[] NOT NULL DEFAULT '{}',
  ativo boolean NOT NULL DEFAULT true,
  ultima_auditoria timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.robo_telemetry_events (
  id bigserial PRIMARY KEY,
  feature_id uuid NOT NULL REFERENCES public.robo_feature_registry(id) ON DELETE CASCADE,
  sessao_id text,
  usuario_hash text,
  acao text NOT NULL CHECK (acao IN ('view','create','update','delete','export','search','submit')),
  duracao_ms int,
  sucesso boolean NOT NULL DEFAULT true,
  codigo_erro text,
  contexto jsonb NOT NULL DEFAULT '{}',
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX robo_tel_feature_dia ON public.robo_telemetry_events (feature_id, criado_em);
CREATE INDEX robo_tel_dia ON public.robo_telemetry_events (criado_em);
CREATE TABLE public.robo_feature_health_daily (
  id bigserial PRIMARY KEY,
  feature_id uuid NOT NULL REFERENCES public.robo_feature_registry(id) ON DELETE CASCADE,
  dia date NOT NULL,
  eventos int NOT NULL DEFAULT 0,
  taxa_erro numeric,
  latencia_p50 int, latencia_p95 int, latencia_p99 int,
  taxa_abandono numeric,
  usuarios_unicos int,
  health_score numeric,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (feature_id, dia)
);
CREATE TABLE public.robo_feature_registry_log (
  id bigserial PRIMARY KEY,
  feature_id uuid,
  operacao text NOT NULL,
  antes jsonb, depois jsonb,
  alterado_por uuid DEFAULT auth.uid(),
  alterado_em timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.robo_feature_registry TO authenticated;
GRANT SELECT ON public.robo_telemetry_events, public.robo_feature_health_daily, public.robo_feature_registry_log TO authenticated;
GRANT ALL ON public.robo_feature_registry, public.robo_telemetry_events, public.robo_feature_health_daily, public.robo_feature_registry_log TO service_role;
GRANT USAGE ON SEQUENCE public.robo_telemetry_events_id_seq, public.robo_feature_health_daily_id_seq, public.robo_feature_registry_log_id_seq TO service_role;

ALTER TABLE public.robo_feature_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.robo_telemetry_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.robo_feature_health_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.robo_feature_registry_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin le registro" ON public.robo_feature_registry FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "admin inclui registro" ON public.robo_feature_registry FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "admin edita registro" ON public.robo_feature_registry FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "admin le eventos" ON public.robo_telemetry_events FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "admin le saude" ON public.robo_feature_health_daily FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "admin le log" ON public.robo_feature_registry_log FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public.robo_tg_registry_log() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.robo_feature_registry_log(feature_id, operacao, antes, depois)
  VALUES (COALESCE(NEW.id, OLD.id), TG_OP,
    CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
    CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END);
  RETURN COALESCE(NEW, OLD);
END $$;
REVOKE ALL ON FUNCTION public.robo_tg_registry_log() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER robo_registry_log AFTER INSERT OR UPDATE OR DELETE ON public.robo_feature_registry
FOR EACH ROW EXECUTE FUNCTION public.robo_tg_registry_log();

-- Canal único de escrita dos eventos: qualquer usuário logado envia, ninguém lê (só admin).
CREATE OR REPLACE FUNCTION public.robo_registrar_eventos(_eventos jsonb) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF auth.uid() IS NULL OR jsonb_typeof(_eventos) <> 'array' OR jsonb_array_length(_eventos) > 200 THEN RETURN 0; END IF;
  INSERT INTO public.robo_telemetry_events(feature_id, sessao_id, usuario_hash, acao, duracao_ms, sucesso, codigo_erro, contexto)
  SELECT r.id, left(e->>'sessao_id',64), left(e->>'usuario_hash',64), e->>'acao',
         LEAST(GREATEST((e->>'duracao_ms')::int,0), 600000), COALESCE((e->>'sucesso')::boolean, true),
         left(e->>'codigo_erro',40),
         jsonb_build_object('rota', left(e->'contexto'->>'rota',200), 'payload_size', (e->'contexto'->>'payload_size')::int,
                            'perfil', left(e->'contexto'->>'perfil',40), 'dispositivo', left(e->'contexto'->>'dispositivo',20))
  FROM jsonb_array_elements(_eventos) e
  JOIN public.robo_feature_registry r ON r.chave = e->>'feature_key' AND r.ativo
  WHERE e->>'acao' IN ('view','create','update','delete','export','search','submit');
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.robo_registrar_eventos(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.robo_registrar_eventos(jsonb) TO authenticated;

-- Saúde diária: 100*(0.35*sucesso + 0.25*latência + 0.20*integridade + 0.10*adoção + 0.10*consistência)
CREATE OR REPLACE FUNCTION public.robo_calcular_saude(_dia date DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente administradores'; END IF;
  INSERT INTO public.robo_feature_health_daily AS h (feature_id, dia, eventos, taxa_erro, latencia_p50, latencia_p95, latencia_p99, taxa_abandono, usuarios_unicos, health_score)
  WITH ev AS (
    SELECT * FROM public.robo_telemetry_events
    WHERE criado_em >= (_dia::timestamp AT TIME ZONE 'America/Sao_Paulo') AND criado_em < ((_dia + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo')
  ), agg AS (
    SELECT feature_id, count(*)::int eventos,
      avg(CASE WHEN sucesso THEN 0 ELSE 1 END) taxa_erro,
      percentile_cont(0.5) WITHIN GROUP (ORDER BY duracao_ms)::int p50,
      percentile_cont(0.95) WITHIN GROUP (ORDER BY duracao_ms)::int p95,
      percentile_cont(0.99) WITHIN GROUP (ORDER BY duracao_ms)::int p99,
      count(DISTINCT usuario_hash)::int usuarios
    FROM ev GROUP BY feature_id
  ), sess AS (
    SELECT feature_id, avg(CASE WHEN so_view THEN 1 ELSE 0 END) abandono FROM (
      SELECT feature_id, sessao_id, bool_and(acao IN ('view','search')) so_view FROM ev WHERE sessao_id IS NOT NULL GROUP BY 1,2) s GROUP BY 1
  ), ad AS (
    SELECT feature_id, count(*) e30 FROM public.robo_telemetry_events
    WHERE criado_em >= ((_dia - 29)::timestamp AT TIME ZONE 'America/Sao_Paulo') AND criado_em < ((_dia + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo') GROUP BY 1
  )
  SELECT a.feature_id, _dia, a.eventos, round(a.taxa_erro,4), a.p50, a.p95, a.p99, round(s.abandono,4), a.usuarios,
    round(100 * (0.35*(1 - a.taxa_erro) + 0.25*(1 - LEAST(COALESCE(a.p95,0)/2000.0, 1)) + 0.20*1 + 0.10*LEAST(COALESCE(d.e30,0)/100.0, 1) + 0.10*1), 1)
  FROM agg a LEFT JOIN sess s USING (feature_id) LEFT JOIN ad d USING (feature_id)
  ON CONFLICT (feature_id, dia) DO UPDATE SET eventos=EXCLUDED.eventos, taxa_erro=EXCLUDED.taxa_erro, latencia_p50=EXCLUDED.latencia_p50,
    latencia_p95=EXCLUDED.latencia_p95, latencia_p99=EXCLUDED.latencia_p99, taxa_abandono=EXCLUDED.taxa_abandono,
    usuarios_unicos=EXCLUDED.usuarios_unicos, health_score=EXCLUDED.health_score, criado_em=now();
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.robo_calcular_saude(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.robo_calcular_saude(date) TO authenticated, service_role;