ALTER TABLE public.sgg_colaboradores
  ADD COLUMN IF NOT EXISTS data_nascimento date,
  ADD COLUMN IF NOT EXISTS fim_experiencia date,
  ADD COLUMN IF NOT EXISTS responsavel text;

-- Nome normalizado: minúsculas, sem acento, sem prefixo "MOT/" ou "Motorista", só letras/números.
CREATE OR REPLACE FUNCTION public.nome_norm(_s text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT nullif(trim(regexp_replace(regexp_replace(
    translate(lower(coalesce(_s, '')), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'),
    '^\s*(motorista\s+|mot\s*[/.:-]\s*)', ''), '[^a-z0-9]+', ' ', 'g')), '')
$$;
GRANT EXECUTE ON FUNCTION public.nome_norm(text) TO authenticated, service_role;

CREATE TABLE public.colaborador_apelidos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome_norm text NOT NULL UNIQUE,
  nome_exemplo text,
  colaborador_id uuid NOT NULL REFERENCES public.sgg_colaboradores(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'desfeito')),
  origem text NOT NULL DEFAULT 'manual' CHECK (origem IN ('manual', 'automatico')),
  confianca numeric,
  motivo text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.colaborador_apelidos TO authenticated;
GRANT ALL ON public.colaborador_apelidos TO service_role;
ALTER TABLE public.colaborador_apelidos ENABLE ROW LEVEL SECURITY;
CREATE POLICY colaborador_apelidos_ver ON public.colaborador_apelidos FOR SELECT TO authenticated
  USING ((SELECT public.sgg_pode(auth.uid())));

ALTER TABLE public.frota_abastecimentos ADD COLUMN IF NOT EXISTS colaborador_id uuid REFERENCES public.sgg_colaboradores(id) ON DELETE SET NULL;
ALTER TABLE public.manut_os
  ADD COLUMN IF NOT EXISTS mecanico_id uuid REFERENCES public.sgg_colaboradores(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS lider_id uuid REFERENCES public.sgg_colaboradores(id) ON DELETE SET NULL;
ALTER TABLE public.manut_solicitacoes
  ADD COLUMN IF NOT EXISTS solicitante_colaborador_id uuid REFERENCES public.sgg_colaboradores(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS responsavel_id uuid REFERENCES public.sgg_colaboradores(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS frota_abastecimentos_colaborador_idx ON public.frota_abastecimentos (colaborador_id);
CREATE INDEX IF NOT EXISTS frota_abastecimentos_motorista_norm_idx ON public.frota_abastecimentos (public.nome_norm(motorista));
CREATE INDEX IF NOT EXISTS manut_os_mecanico_idx ON public.manut_os (mecanico_id);
CREATE INDEX IF NOT EXISTS manut_os_lider_idx ON public.manut_os (lider_id);
CREATE INDEX IF NOT EXISTS escalas_colaborador_idx ON public.escalas (colaborador_id);

-- Colaborador de um nome: vínculo aprendido (ativo), senão nome igual a um único colaborador ativo
-- (nunca o par que o usuário desfez).
CREATE OR REPLACE FUNCTION public.colaborador_por_nome(_nome text)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE n text := public.nome_norm(_nome); a record; ids uuid[];
BEGIN
  IF n IS NULL THEN RETURN NULL; END IF;
  SELECT colaborador_id, status INTO a FROM public.colaborador_apelidos WHERE nome_norm = n;
  IF FOUND AND a.status = 'ativo' THEN RETURN a.colaborador_id; END IF;
  SELECT array_agg(id) INTO ids FROM public.sgg_colaboradores WHERE ativo AND public.nome_norm(nome) = n;
  IF coalesce(array_length(ids, 1), 0) <> 1 THEN RETURN NULL; END IF;
  IF FOUND AND a.status = 'desfeito' AND a.colaborador_id = ids[1] THEN RETURN NULL; END IF;
  RETURN ids[1];
END $$;
REVOKE ALL ON FUNCTION public.colaborador_por_nome(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.colaborador_por_nome(text) TO service_role;

CREATE OR REPLACE FUNCTION public.tg_abast_colaborador() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.colaborador_id IS NULL)
     OR (TG_OP = 'UPDATE' AND NEW.motorista IS DISTINCT FROM OLD.motorista AND NEW.colaborador_id IS NOT DISTINCT FROM OLD.colaborador_id) THEN
    NEW.colaborador_id := public.colaborador_por_nome(NEW.motorista);
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.tg_escala_colaborador() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.colaborador_id IS NULL)
     OR (TG_OP = 'UPDATE' AND NEW.motorista IS DISTINCT FROM OLD.motorista AND NEW.colaborador_id IS NOT DISTINCT FROM OLD.colaborador_id) THEN
    NEW.colaborador_id := coalesce(public.colaborador_por_nome(NEW.motorista), CASE WHEN TG_OP = 'UPDATE' THEN NULL END);
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.tg_os_colaborador() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.mecanico IS DISTINCT FROM OLD.mecanico THEN NEW.mecanico_id := public.colaborador_por_nome(NEW.mecanico); END IF;
  IF TG_OP = 'INSERT' OR NEW.lider IS DISTINCT FROM OLD.lider THEN NEW.lider_id := public.colaborador_por_nome(NEW.lider); END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.tg_solicitacao_colaborador() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.solicitante_nome IS DISTINCT FROM OLD.solicitante_nome THEN NEW.solicitante_colaborador_id := public.colaborador_por_nome(NEW.solicitante_nome); END IF;
  IF TG_OP = 'INSERT' OR NEW.responsavel IS DISTINCT FROM OLD.responsavel THEN NEW.responsavel_id := public.colaborador_por_nome(NEW.responsavel); END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_abast_colaborador() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_escala_colaborador() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_os_colaborador() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_solicitacao_colaborador() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER b_colaborador BEFORE INSERT OR UPDATE OF motorista ON public.frota_abastecimentos
  FOR EACH ROW EXECUTE FUNCTION public.tg_abast_colaborador();
CREATE TRIGGER b_colaborador BEFORE INSERT OR UPDATE OF motorista ON public.escalas
  FOR EACH ROW EXECUTE FUNCTION public.tg_escala_colaborador();
CREATE TRIGGER b_colaborador BEFORE INSERT OR UPDATE OF mecanico, lider ON public.manut_os
  FOR EACH ROW EXECUTE FUNCTION public.tg_os_colaborador();
CREATE TRIGGER b_colaborador BEFORE INSERT OR UPDATE OF solicitante_nome, responsavel ON public.manut_solicitacoes
  FOR EACH ROW EXECUTE FUNCTION public.tg_solicitacao_colaborador();

-- Liga um nome (como aparece nos lançamentos) a um colaborador, lembra o vínculo e aplica em tudo que tem esse nome.
CREATE OR REPLACE FUNCTION public.vincular_nome_colaborador(_nome text, _colaborador uuid, _automatico boolean DEFAULT false, _confianca numeric DEFAULT NULL, _motivo text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _u uuid := auth.uid(); n text := public.nome_norm(_nome); a record; c record;
  q_ab int := 0; q_es int := 0; q_os int := 0; q_so int := 0; x int;
BEGIN
  IF _u IS NULL OR NOT public.sgg_pode(_u) THEN RAISE EXCEPTION 'Sem permissão para vincular colaboradores.'; END IF;
  IF n IS NULL THEN RAISE EXCEPTION 'Nome vazio.'; END IF;
  SELECT id, filial_id, nome INTO c FROM public.sgg_colaboradores WHERE id = _colaborador;
  IF NOT FOUND OR NOT public.filial_visivel(_u, c.filial_id) THEN RAISE EXCEPTION 'Colaborador não encontrado.'; END IF;
  SELECT * INTO a FROM public.colaborador_apelidos WHERE nome_norm = n;
  IF _automatico AND FOUND AND (a.status = 'ativo' OR a.colaborador_id = _colaborador) THEN
    RETURN jsonb_build_object('ignorado', true);
  END IF;
  INSERT INTO public.colaborador_apelidos (nome_norm, nome_exemplo, colaborador_id, status, origem, confianca, motivo, created_by)
  VALUES (n, _nome, _colaborador, 'ativo', CASE WHEN _automatico THEN 'automatico' ELSE 'manual' END, _confianca, _motivo, _u)
  ON CONFLICT (nome_norm) DO UPDATE SET colaborador_id = EXCLUDED.colaborador_id, status = 'ativo', origem = EXCLUDED.origem,
    confianca = EXCLUDED.confianca, motivo = EXCLUDED.motivo, nome_exemplo = EXCLUDED.nome_exemplo, created_by = _u, updated_at = now();

  UPDATE public.frota_abastecimentos SET colaborador_id = _colaborador
   WHERE public.nome_norm(motorista) = n AND colaborador_id IS DISTINCT FROM _colaborador
     AND (filial_id IS NULL OR public.filial_visivel(_u, filial_id));
  GET DIAGNOSTICS q_ab = ROW_COUNT;
  UPDATE public.escalas SET colaborador_id = _colaborador
   WHERE public.nome_norm(motorista) = n AND colaborador_id IS DISTINCT FROM _colaborador AND public.user_can_access_contract(_u, contract_id);
  GET DIAGNOSTICS q_es = ROW_COUNT;
  UPDATE public.manut_os SET mecanico_id = _colaborador WHERE public.nome_norm(mecanico) = n AND mecanico_id IS DISTINCT FROM _colaborador;
  GET DIAGNOSTICS x = ROW_COUNT; q_os := q_os + x;
  UPDATE public.manut_os SET lider_id = _colaborador WHERE public.nome_norm(lider) = n AND lider_id IS DISTINCT FROM _colaborador;
  GET DIAGNOSTICS x = ROW_COUNT; q_os := q_os + x;
  UPDATE public.manut_solicitacoes SET solicitante_colaborador_id = _colaborador
   WHERE public.nome_norm(solicitante_nome) = n AND solicitante_colaborador_id IS DISTINCT FROM _colaborador AND public.filial_visivel(_u, filial_id);
  GET DIAGNOSTICS x = ROW_COUNT; q_so := q_so + x;
  UPDATE public.manut_solicitacoes SET responsavel_id = _colaborador
   WHERE public.nome_norm(responsavel) = n AND responsavel_id IS DISTINCT FROM _colaborador AND public.filial_visivel(_u, filial_id);
  GET DIAGNOSTICS x = ROW_COUNT; q_so := q_so + x;
  RETURN jsonb_build_object('abastecimentos', q_ab, 'escalas', q_es, 'manutencoes', q_os + q_so);
END $$;
REVOKE ALL ON FUNCTION public.vincular_nome_colaborador(text, uuid, boolean, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vincular_nome_colaborador(text, uuid, boolean, numeric, text) TO authenticated, service_role;

-- Desfaz um vínculo aprendido: tira o colaborador dos registros com esse nome e nunca reaplica esse par sozinho.
CREATE OR REPLACE FUNCTION public.desfazer_vinculo_nome(_nome text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _u uuid := auth.uid(); n text := public.nome_norm(_nome); a record; t int := 0; x int;
BEGIN
  IF _u IS NULL OR NOT public.sgg_pode(_u) THEN RAISE EXCEPTION 'Sem permissão para vincular colaboradores.'; END IF;
  SELECT * INTO a FROM public.colaborador_apelidos WHERE nome_norm = n;
  IF NOT FOUND THEN RETURN 0; END IF;
  UPDATE public.colaborador_apelidos SET status = 'desfeito', created_by = _u, updated_at = now() WHERE id = a.id;
  UPDATE public.frota_abastecimentos SET colaborador_id = NULL WHERE public.nome_norm(motorista) = n AND colaborador_id = a.colaborador_id
    AND (filial_id IS NULL OR public.filial_visivel(_u, filial_id));
  GET DIAGNOSTICS x = ROW_COUNT; t := t + x;
  UPDATE public.escalas SET colaborador_id = NULL WHERE public.nome_norm(motorista) = n AND colaborador_id = a.colaborador_id AND public.user_can_access_contract(_u, contract_id);
  GET DIAGNOSTICS x = ROW_COUNT; t := t + x;
  UPDATE public.manut_os SET mecanico_id = NULL WHERE public.nome_norm(mecanico) = n AND mecanico_id = a.colaborador_id;
  GET DIAGNOSTICS x = ROW_COUNT; t := t + x;
  UPDATE public.manut_os SET lider_id = NULL WHERE public.nome_norm(lider) = n AND lider_id = a.colaborador_id;
  GET DIAGNOSTICS x = ROW_COUNT; t := t + x;
  UPDATE public.manut_solicitacoes SET solicitante_colaborador_id = NULL WHERE public.nome_norm(solicitante_nome) = n AND solicitante_colaborador_id = a.colaborador_id;
  GET DIAGNOSTICS x = ROW_COUNT; t := t + x;
  UPDATE public.manut_solicitacoes SET responsavel_id = NULL WHERE public.nome_norm(responsavel) = n AND responsavel_id = a.colaborador_id;
  GET DIAGNOSTICS x = ROW_COUNT; t := t + x;
  RETURN t;
END $$;
REVOKE ALL ON FUNCTION public.desfazer_vinculo_nome(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.desfazer_vinculo_nome(text) TO authenticated, service_role;

-- Backfill: nomes iguais ao cadastro.
UPDATE public.frota_abastecimentos SET colaborador_id = public.colaborador_por_nome(motorista) WHERE colaborador_id IS NULL AND motorista IS NOT NULL;
UPDATE public.escalas SET colaborador_id = public.colaborador_por_nome(motorista) WHERE colaborador_id IS NULL AND motorista IS NOT NULL;
UPDATE public.manut_os SET mecanico_id = public.colaborador_por_nome(mecanico), lider_id = public.colaborador_por_nome(lider) WHERE mecanico IS NOT NULL OR lider IS NOT NULL;
UPDATE public.manut_solicitacoes SET solicitante_colaborador_id = public.colaborador_por_nome(solicitante_nome), responsavel_id = public.colaborador_por_nome(responsavel)
 WHERE solicitante_nome IS NOT NULL OR responsavel IS NOT NULL;