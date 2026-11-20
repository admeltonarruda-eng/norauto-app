
CREATE TABLE public.contract_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL,
  tabela text NOT NULL,
  registro_id uuid,
  acao text NOT NULL,
  campos jsonb NOT NULL DEFAULT '{}'::jsonb,
  user_id uuid,
  user_nome text,
  user_email text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contract_audit_log_contract_idx ON public.contract_audit_log (contract_id, created_at DESC);
GRANT SELECT ON public.contract_audit_log TO authenticated;
GRANT ALL ON public.contract_audit_log TO service_role;
ALTER TABLE public.contract_audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY contract_audit_select ON public.contract_audit_log FOR SELECT TO authenticated
  USING (public.user_can_access_contract(auth.uid(), contract_id) AND public.tem_permissao(auth.uid(), 'contratos', 'ver'));

CREATE OR REPLACE FUNCTION public.contract_audit_trg()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o jsonb; n jsonb; diff jsonb := '{}'::jsonb; k text; cid uuid; rid uuid; uid uuid := auth.uid(); nm text; em text;
BEGIN
  o := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END;
  n := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END;
  rid := (coalesce(n, o)->>'id')::uuid;
  cid := CASE WHEN TG_TABLE_NAME = 'contracts' THEN rid ELSE (coalesce(n, o)->>'contract_id')::uuid END;
  IF cid IS NULL THEN RETURN coalesce(NEW, OLD); END IF;
  IF TG_OP = 'UPDATE' THEN
    FOR k IN SELECT jsonb_object_keys(n) LOOP
      IF k NOT IN ('updated_at') AND (o->k) IS DISTINCT FROM (n->k) THEN
        diff := diff || jsonb_build_object(k, jsonb_build_object('antes', o->k, 'depois', n->k));
      END IF;
    END LOOP;
    IF diff = '{}'::jsonb THEN RETURN NEW; END IF;
  ELSIF TG_OP = 'INSERT' THEN diff := jsonb_strip_nulls(n);
  ELSE diff := jsonb_strip_nulls(o);
  END IF;
  IF uid IS NOT NULL THEN SELECT full_name, email INTO nm, em FROM profiles WHERE id = uid; END IF;
  INSERT INTO contract_audit_log (contract_id, tabela, registro_id, acao, campos, user_id, user_nome, user_email)
  VALUES (cid, TG_TABLE_NAME, rid, lower(TG_OP), diff, uid, nm, em);
  RETURN coalesce(NEW, OLD);
END $$;
REVOKE EXECUTE ON FUNCTION public.contract_audit_trg() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER contract_audit AFTER INSERT OR UPDATE OR DELETE ON public.contracts FOR EACH ROW EXECUTE FUNCTION public.contract_audit_trg();
CREATE TRIGGER contract_audit AFTER INSERT OR UPDATE OR DELETE ON public.contract_amendments FOR EACH ROW EXECUTE FUNCTION public.contract_audit_trg();
CREATE TRIGGER contract_audit AFTER INSERT OR UPDATE OR DELETE ON public.contract_readjustments FOR EACH ROW EXECUTE FUNCTION public.contract_audit_trg();
CREATE TRIGGER contract_audit AFTER INSERT OR UPDATE OR DELETE ON public.billing_fronts FOR EACH ROW EXECUTE FUNCTION public.contract_audit_trg();

-- Permissões por perfil: só restringem o que as regras atuais já permitem
DROP POLICY contracts_select ON public.contracts;
CREATE POLICY contracts_select ON public.contracts FOR SELECT USING (
  ((gestor_id = auth.uid()) OR (fiscal_id = auth.uid()) OR (analista_id = auth.uid()) OR (fornecedor_id = auth.uid())
   OR ((has_role(auth.uid(),'admin') OR has_role(auth.uid(),'gestor') OR has_role(auth.uid(),'gerente_geral')) AND contrato_filial_ok(auth.uid(), filial_id, id)))
  AND (SELECT tem_permissao(auth.uid(), 'contratos', 'ver')));
DROP POLICY contracts_insert ON public.contracts;
CREATE POLICY contracts_insert ON public.contracts FOR INSERT WITH CHECK (
  (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'gestor'))
  AND ((SELECT ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT filiais_permitidas(auth.uid()))))
  AND tem_permissao(auth.uid(), 'contratos', 'editar'));
DROP POLICY contracts_update ON public.contracts;
CREATE POLICY contracts_update ON public.contracts FOR UPDATE
  USING ((has_role(auth.uid(),'admin') OR has_role(auth.uid(),'gestor')) AND contrato_filial_ok(auth.uid(), filial_id, id) AND tem_permissao(auth.uid(), 'contratos', 'editar'))
  WITH CHECK ((has_role(auth.uid(),'admin') OR has_role(auth.uid(),'gestor')) AND contrato_filial_ok(auth.uid(), filial_id, id) AND tem_permissao(auth.uid(), 'contratos', 'editar'));
DROP POLICY contracts_delete ON public.contracts;
CREATE POLICY contracts_delete ON public.contracts FOR DELETE
  USING ((has_role(auth.uid(),'admin') OR has_role(auth.uid(),'gestor')) AND contrato_filial_ok(auth.uid(), filial_id, id) AND tem_permissao(auth.uid(), 'contratos', 'excluir'));
DROP POLICY amend_insert ON public.contract_amendments;
CREATE POLICY amend_insert ON public.contract_amendments FOR INSERT WITH CHECK (
  (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'gestor')) AND user_can_access_contract(auth.uid(), contract_id) AND tem_permissao(auth.uid(), 'contratos', 'editar'));
DROP POLICY amend_delete ON public.contract_amendments;
CREATE POLICY amend_delete ON public.contract_amendments FOR DELETE USING (
  (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'gestor')) AND user_can_access_contract(auth.uid(), contract_id) AND tem_permissao(auth.uid(), 'contratos', 'excluir'));

CREATE OR REPLACE FUNCTION public.apply_contract_readjustment(_contract_id uuid, _percentual numeric, _indice text, _data_aplicacao date, _observacoes text DEFAULT NULL::text)
 RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid(); antes numeric; depois numeric; fator numeric;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Faça login para continuar'; END IF;
  IF NOT (has_role(uid,'admin') OR has_role(uid,'gestor')) THEN
    RAISE EXCEPTION 'Somente administradores e gestores podem aplicar reajustes';
  END IF;
  IF NOT public.tem_permissao(uid, 'contratos', 'aprovar') THEN RAISE EXCEPTION 'Seu perfil não tem permissão para aprovar reajustes de contratos'; END IF;
  IF NOT public.user_can_access_contract(uid, _contract_id) THEN RAISE EXCEPTION 'Contrato de outra filial'; END IF;
  IF _percentual IS NULL OR _percentual <= -50 OR _percentual > 100 THEN
    RAISE EXCEPTION 'Percentual de reajuste inválido';
  END IF;
  IF coalesce(btrim(_indice),'') = '' THEN RAISE EXCEPTION 'Informe o índice do reajuste'; END IF;
  IF NOT EXISTS (SELECT 1 FROM contracts WHERE id = _contract_id) THEN RAISE EXCEPTION 'Contrato não encontrado'; END IF;
  SELECT coalesce(sum(coalesce(valor_mensal_medio, valor_contratual, 0)),0) INTO antes
    FROM billing_fronts WHERE contract_id = _contract_id AND ativo;
  IF antes <= 0 THEN RAISE EXCEPTION 'O contrato não tem valor mensal nas frentes ativas para reajustar'; END IF;
  fator := 1 + _percentual / 100;
  UPDATE billing_fronts SET
    valor_mensal_medio = round(coalesce(valor_mensal_medio, valor_contratual, 0) * fator, 2),
    aplicacao_reajuste = 'SIM', indice_reajuste = _indice,
    proximo_reajuste = (_data_aplicacao + interval '1 year')::date, updated_at = now()
  WHERE contract_id = _contract_id AND ativo;
  SELECT coalesce(sum(valor_mensal_medio),0) INTO depois FROM billing_fronts WHERE contract_id = _contract_id AND ativo;
  UPDATE contracts SET
    proximo_reajuste = (_data_aplicacao + interval '1 year')::date, indice_reajuste = _indice, aplicacao_reajuste = 'SIM',
    situacao_reajuste = 'APLICADO ' || to_char(_data_aplicacao, 'DD/MM/YYYY') || ' (' || replace(to_char(_percentual, 'FM990D00'), '.', ',') || '%)',
    updated_at = now()
  WHERE id = _contract_id;
  INSERT INTO contract_readjustments (contract_id, data_aplicacao, indice, percentual, valor_mensal_anterior, valor_mensal_novo, observacoes, created_by)
  VALUES (_contract_id, _data_aplicacao, btrim(_indice), _percentual, antes, depois, nullif(btrim(_observacoes),''), uid);
  RETURN depois;
END $function$;
