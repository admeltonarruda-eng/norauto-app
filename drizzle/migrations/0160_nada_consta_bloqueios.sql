CREATE TABLE public.nada_consta_bloqueios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  competencia text NOT NULL,
  etapa text NOT NULL CHECK (etapa IN ('quitacao','declaracao')),
  motivo text NOT NULL,
  pendencias jsonb NOT NULL DEFAULT '[]'::jsonb,
  resolvido_em timestamptz
);
CREATE UNIQUE INDEX nada_consta_bloq_aberto_uq ON public.nada_consta_bloqueios (contract_id, competencia, etapa) WHERE resolvido_em IS NULL;
GRANT SELECT ON public.nada_consta_bloqueios TO authenticated;
GRANT ALL ON public.nada_consta_bloqueios TO service_role;
ALTER TABLE public.nada_consta_bloqueios ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Responsáveis veem bloqueios" ON public.nada_consta_bloqueios FOR SELECT TO authenticated
  USING ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral')) AND public.user_can_access_contract(auth.uid(), contract_id));

CREATE OR REPLACE FUNCTION public.nada_consta_registrar_bloqueio(_contract uuid, _competencia text, _etapa text, _motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p jsonb;
BEGIN
  SELECT coalesce(jsonb_agg(n),'[]') INTO p FROM jsonb_array_elements(nada_consta_notas_mes_anterior(_contract,_competencia)) n WHERE (n->>'pendente')::boolean;
  INSERT INTO nada_consta_bloqueios (contract_id, competencia, etapa, motivo, pendencias) VALUES (_contract, _competencia, _etapa, _motivo, p)
  ON CONFLICT (contract_id, competencia, etapa) WHERE resolvido_em IS NULL DO UPDATE SET motivo = EXCLUDED.motivo, pendencias = EXCLUDED.pendencias, created_at = now();
END $$;
REVOKE ALL ON FUNCTION public.nada_consta_registrar_bloqueio(uuid,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nada_consta_registrar_bloqueio(uuid,text,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.tg_nada_consta_ao_enviar()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE comp text;
BEGIN
  IF NEW.status <> 'enviado' OR (TG_OP='UPDATE' AND OLD.status = 'enviado') THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT 1 FROM nada_consta_config WHERE contract_id=NEW.contract_id AND ativo) THEN RETURN NEW; END IF;
  SELECT to_char(periodo_fim,'YYYY-MM') INTO comp FROM measurements WHERE id = NEW.measurement_id;
  IF comp IS NULL OR EXISTS (SELECT 1 FROM nada_consta_declaracoes WHERE contract_id=NEW.contract_id AND competencia=comp) THEN RETURN NEW; END IF;
  BEGIN
    PERFORM nada_consta_montar(NEW.contract_id, comp, 1, NULL, 'automatico', NULL);
  EXCEPTION WHEN OTHERS THEN
    PERFORM nada_consta_registrar_bloqueio(NEW.contract_id, comp, 'declaracao', SQLERRM);
  END;
  RETURN NEW;
END $$;

-- Tentativa de assinar com notas pendentes: registra o bloqueio e avisa, sem desfazer o registro.
CREATE OR REPLACE FUNCTION public.nada_consta_assinar_quitacao(_contract uuid, _competencia text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE notas jsonb; qid uuid; nome text; decl uuid; ref text; npend int;
BEGIN
  IF NOT (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'gerente_geral')) OR NOT user_can_access_contract(auth.uid(), _contract) THEN
    RAISE EXCEPTION 'Sem permissão para assinar a quitação deste contrato'; END IF;
  IF _competencia !~ '^\d{4}-\d{2}$' THEN RAISE EXCEPTION 'Competência inválida'; END IF;
  notas := nada_consta_notas_mes_anterior(_contract, _competencia);
  SELECT count(*) INTO npend FROM jsonb_array_elements(notas) n WHERE (n->>'pendente')::boolean;
  IF npend > 0 THEN
    PERFORM nada_consta_registrar_bloqueio(_contract, _competencia, 'quitacao', 'Há notas do mês anterior pendentes; registre os pagamentos antes de assinar');
    RETURN jsonb_build_object('bloqueado', true, 'pendentes', npend);
  END IF;
  ref := to_char(to_date(_competencia||'-01','YYYY-MM-DD') - interval '1 month','YYYY-MM');
  SELECT full_name INTO nome FROM profiles WHERE id = auth.uid();
  INSERT INTO nada_consta_quitacoes (assinado_por, assinante_nome, contract_id, competencia, mes_referencia, notas, sha256)
  VALUES (auth.uid(), nome, _contract, _competencia, ref, notas, encode(sha256(convert_to(_contract::text||_competencia||notas::text||auth.uid()::text||now()::text,'UTF8')),'hex'))
  RETURNING id INTO qid;
  UPDATE nada_consta_bloqueios SET resolvido_em = now() WHERE contract_id=_contract AND competencia=_competencia AND etapa='quitacao' AND resolvido_em IS NULL;
  IF EXISTS (SELECT 1 FROM nada_consta_config WHERE contract_id=_contract AND ativo)
     AND NOT EXISTS (SELECT 1 FROM nada_consta_declaracoes WHERE contract_id=_contract AND competencia=_competencia)
     AND EXISTS (SELECT 1 FROM measurement_dispatches md JOIN measurements m ON m.id=md.measurement_id
                 WHERE md.contract_id=_contract AND md.status='enviado' AND to_char(m.periodo_fim,'YYYY-MM')=_competencia) THEN
    decl := nada_consta_montar(_contract, _competencia, 1, NULL, 'automatico', NULL);
  END IF;
  RETURN jsonb_build_object('quitacao_id', qid, 'declaracao_id', decl, 'bloqueado', false);
END $$;

CREATE OR REPLACE FUNCTION public.tg_nada_consta_resolver_bloqueio()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE nada_consta_bloqueios SET resolvido_em = now() WHERE contract_id=NEW.contract_id AND competencia=NEW.competencia AND resolvido_em IS NULL;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_nada_consta_resolver_bloqueio() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER nada_consta_resolver_bloqueio AFTER INSERT ON public.nada_consta_declaracoes
  FOR EACH ROW EXECUTE FUNCTION public.tg_nada_consta_resolver_bloqueio();