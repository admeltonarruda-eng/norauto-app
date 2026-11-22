ALTER TABLE public.rp_decisoes_humanas ADD COLUMN rotulo text CHECK (rotulo IN ('fraude_confirmada','erro_de_lancamento','legitimo','dado_incompleto'));
CREATE OR REPLACE FUNCTION public.rp_decisao_rotulo() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN IF NEW.rotulo IS NULL THEN RAISE EXCEPTION 'Toda decisão precisa de rótulo (fraude_confirmada, erro_de_lancamento, legitimo, dado_incompleto)'; END IF; RETURN NEW; END $$;
CREATE TRIGGER rp_dh_rotulo BEFORE INSERT ON public.rp_decisoes_humanas FOR EACH ROW EXECUTE FUNCTION public.rp_decisao_rotulo();

CREATE TABLE public.rp_casos_regressao(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  abastecimento_id uuid NOT NULL, avaliacao_id uuid NOT NULL, decisao_humana_id uuid NOT NULL UNIQUE, filial_id uuid,
  rotulo text NOT NULL, decisao_esperada text NOT NULL CHECK (decisao_esperada IN ('aprovado','ressalva','retido','bloqueado')),
  features jsonb NOT NULL, ativo boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.rp_engine_versoes(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), numero integer NOT NULL UNIQUE, versao text NOT NULL UNIQUE,
  catalogo jsonb NOT NULL, proposta_id uuid, execucao_id uuid, motivo text NOT NULL, criado_por uuid, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.rp_regra_propostas(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), codigo text NOT NULL REFERENCES public.rp_achados_catalogo(codigo),
  pontos_antes integer NOT NULL, pontos_depois integer NOT NULL CHECK (pontos_depois BETWEEN 0 AND 100), motivo text NOT NULL CHECK (length(trim(motivo)) >= 5),
  origem text NOT NULL DEFAULT 'manual' CHECK (origem IN ('manual','calibracao')),
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','ativada','descartada')),
  criado_por uuid, ativada_em timestamptz, ativada_por uuid, engine_versao text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.rp_regressao_execucoes(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), proposta_id uuid REFERENCES public.rp_regra_propostas(id), engine_versao text NOT NULL,
  total integer NOT NULL, mudaram integer NOT NULL, acertos_atual integer NOT NULL, acertos_proposta integer,
  resultados jsonb NOT NULL, executado_por uuid, created_at timestamptz NOT NULL DEFAULT now());

GRANT SELECT, UPDATE ON public.rp_casos_regressao TO authenticated;
GRANT SELECT ON public.rp_engine_versoes, public.rp_regressao_execucoes TO authenticated;
GRANT SELECT, INSERT ON public.rp_regra_propostas TO authenticated;
GRANT ALL ON public.rp_casos_regressao, public.rp_engine_versoes, public.rp_regra_propostas, public.rp_regressao_execucoes TO service_role;
ALTER TABLE public.rp_casos_regressao ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rp_engine_versoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rp_regra_propostas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rp_regressao_execucoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY rp_cr_ver ON public.rp_casos_regressao FOR SELECT TO authenticated USING ((SELECT public.rp_nivel_usuario(auth.uid())) >= 1);
CREATE POLICY rp_cr_gerir ON public.rp_casos_regressao FOR UPDATE TO authenticated USING ((SELECT public.rp_gestor(auth.uid()))) WITH CHECK ((SELECT public.rp_gestor(auth.uid())));
CREATE POLICY rp_ev_ver ON public.rp_engine_versoes FOR SELECT TO authenticated USING ((SELECT public.rp_nivel_usuario(auth.uid())) >= 1);
CREATE POLICY rp_re_ver ON public.rp_regressao_execucoes FOR SELECT TO authenticated USING ((SELECT public.rp_nivel_usuario(auth.uid())) >= 1);
CREATE POLICY rp_rp_ver ON public.rp_regra_propostas FOR SELECT TO authenticated USING ((SELECT public.rp_nivel_usuario(auth.uid())) >= 1);
CREATE POLICY rp_rp_criar ON public.rp_regra_propostas FOR INSERT TO authenticated WITH CHECK ((SELECT public.rp_gestor(auth.uid())) AND status = 'pendente' AND criado_por = auth.uid());

-- Casos: só ativo/decisão esperada mudam; versões e execuções são imutáveis; propostas só mudam de status pela RPC.
CREATE OR REPLACE FUNCTION public.rp_casos_guarda() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Casos de regressão não são excluídos; desative'; END IF;
  IF (to_jsonb(NEW) - 'ativo' - 'decisao_esperada') <> (to_jsonb(OLD) - 'ativo' - 'decisao_esperada') THEN RAISE EXCEPTION 'Caso de regressão: só ativo e decisão esperada podem mudar'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER rp_cr_guarda BEFORE UPDATE OR DELETE ON public.rp_casos_regressao FOR EACH ROW EXECUTE FUNCTION public.rp_casos_guarda();
CREATE TRIGGER rp_ev_imut BEFORE UPDATE OR DELETE ON public.rp_engine_versoes FOR EACH ROW EXECUTE FUNCTION public.rp_imutavel();
CREATE TRIGGER rp_re_imut BEFORE UPDATE OR DELETE ON public.rp_regressao_execucoes FOR EACH ROW EXECUTE FUNCTION public.rp_imutavel();
CREATE OR REPLACE FUNCTION public.rp_propostas_guarda() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Propostas não são excluídas'; END IF;
  IF OLD.status <> 'pendente' OR coalesce(current_setting('rp.ativacao', true),'') <> '1'
     OR (to_jsonb(NEW) - 'status' - 'ativada_em' - 'ativada_por' - 'engine_versao') <> (to_jsonb(OLD) - 'status' - 'ativada_em' - 'ativada_por' - 'engine_versao')
  THEN RAISE EXCEPTION 'Proposta só muda pela ativação ou descarte'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER rp_rp_guarda BEFORE UPDATE OR DELETE ON public.rp_regra_propostas FOR EACH ROW EXECUTE FUNCTION public.rp_propostas_guarda();
CREATE TRIGGER rp_cr_aud AFTER UPDATE ON public.rp_casos_regressao FOR EACH ROW EXECUTE FUNCTION public.rp_auditar();
CREATE TRIGGER rp_rp_aud AFTER INSERT OR UPDATE ON public.rp_regra_propostas FOR EACH ROW EXECUTE FUNCTION public.rp_auditar();
CREATE TRIGGER rp_ev_aud AFTER INSERT ON public.rp_engine_versoes FOR EACH ROW EXECUTE FUNCTION public.rp_auditar();

-- Pontos/severidade/bloqueio do catálogo só mudam pela ativação (que exige a suíte).
CREATE OR REPLACE FUNCTION public.rp_catalogo_guarda() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF (NEW.pontos, NEW.severidade, NEW.bloqueio_duro) IS DISTINCT FROM (OLD.pontos, OLD.severidade, OLD.bloqueio_duro)
     AND coalesce(current_setting('rp.ativacao', true),'') <> '1' THEN
    RAISE EXCEPTION 'Regra só muda por proposta testada na suíte de regressão e ativada'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER rp_ac_guarda BEFORE UPDATE ON public.rp_achados_catalogo FOR EACH ROW EXECUTE FUNCTION public.rp_catalogo_guarda();

CREATE OR REPLACE FUNCTION public.rp_nova_engine(_motivo text, _proposta uuid, _execucao uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n integer; v text;
BEGIN
  SELECT coalesce(max(numero),0)+1 INTO n FROM public.rp_engine_versoes;
  v := 'aval-1.2.0+r' || n;
  INSERT INTO public.rp_engine_versoes(numero, versao, catalogo, proposta_id, execucao_id, motivo, criado_por)
  SELECT n, v, coalesce(jsonb_agg(jsonb_build_object('codigo',codigo,'pontos',pontos,'severidade',severidade,'bloqueio_duro',bloqueio_duro) ORDER BY codigo),'[]'), _proposta, _execucao, _motivo, auth.uid() FROM public.rp_achados_catalogo;
  RETURN v; END $$;
REVOKE EXECUTE ON FUNCTION public.rp_nova_engine(text,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rp_nova_engine(text,uuid,uuid) TO service_role;
SELECT public.rp_nova_engine('Versão inicial (catálogo vigente)', NULL, NULL);

-- Ativa: exige execução da suíte para esta proposta, feita com o catálogo atual; cria nova engine_version.
CREATE OR REPLACE FUNCTION public.rp_ativar_proposta(_id uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p record; e record; atual integer; v text;
BEGIN
  IF NOT (public.rp_gestor(auth.uid()) OR auth.role() = 'service_role') THEN RAISE EXCEPTION 'Apenas admin ou gerente geral'; END IF;
  SELECT * INTO p FROM public.rp_regra_propostas WHERE id=_id FOR UPDATE;
  IF p IS NULL OR p.status <> 'pendente' THEN RAISE EXCEPTION 'Proposta inexistente ou já encerrada'; END IF;
  SELECT pontos INTO atual FROM public.rp_achados_catalogo WHERE codigo=p.codigo FOR UPDATE;
  IF atual <> p.pontos_antes THEN RAISE EXCEPTION 'A regra mudou desde a proposta (% → %); crie nova proposta', p.pontos_antes, atual; END IF;
  SELECT * INTO e FROM public.rp_regressao_execucoes WHERE proposta_id=_id AND engine_versao=(SELECT versao FROM public.rp_engine_versoes ORDER BY numero DESC LIMIT 1) ORDER BY created_at DESC LIMIT 1;
  IF e IS NULL THEN RAISE EXCEPTION 'Rode a suíte de regressão com esta proposta na versão atual do motor antes de ativar'; END IF;
  PERFORM set_config('rp.ativacao','1',true);
  UPDATE public.rp_achados_catalogo SET pontos=p.pontos_depois WHERE codigo=p.codigo;
  v := public.rp_nova_engine(p.codigo || ': ' || p.pontos_antes || ' → ' || p.pontos_depois || ' · ' || p.motivo, _id, e.id);
  UPDATE public.rp_regra_propostas SET status='ativada', ativada_em=now(), ativada_por=auth.uid(), engine_versao=v WHERE id=_id;
  PERFORM set_config('rp.ativacao','',true);
  RETURN v; END $$;
REVOKE EXECUTE ON FUNCTION public.rp_ativar_proposta(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rp_ativar_proposta(uuid) TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.rp_descartar_proposta(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.rp_gestor(auth.uid()) THEN RAISE EXCEPTION 'Apenas admin ou gerente geral'; END IF;
  PERFORM set_config('rp.ativacao','1',true);
  UPDATE public.rp_regra_propostas SET status='descartada', ativada_em=now(), ativada_por=auth.uid() WHERE id=_id AND status='pendente';
  IF NOT FOUND THEN RAISE EXCEPTION 'Proposta inexistente ou já encerrada'; END IF;
  PERFORM set_config('rp.ativacao','',true);
END $$;
REVOKE EXECUTE ON FUNCTION public.rp_descartar_proposta(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rp_descartar_proposta(uuid) TO authenticated;

-- Desfazer calibração também versiona o motor.
CREATE OR REPLACE FUNCTION public.rp_calibracao_desfazer(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c record;
BEGIN
  IF NOT public.rp_gestor(auth.uid()) THEN RAISE EXCEPTION 'Apenas admin ou gerente geral'; END IF;
  SELECT * INTO c FROM public.rp_calibracoes WHERE id = _id FOR UPDATE;
  IF c IS NULL OR c.desfeito_em IS NOT NULL THEN RAISE EXCEPTION 'Calibração inexistente ou já desfeita'; END IF;
  PERFORM set_config('rp.ativacao','1',true);
  UPDATE public.rp_achados_catalogo SET pontos = c.pontos_antes WHERE codigo = c.codigo;
  UPDATE public.rp_calibracoes SET desfeito_em = now(), desfeito_por = auth.uid() WHERE id = _id;
  PERFORM public.rp_nova_engine('Desfeita calibração ' || c.codigo || ': ' || c.pontos_depois || ' → ' || c.pontos_antes, NULL, NULL);
  PERFORM set_config('rp.ativacao','',true);
END $$;