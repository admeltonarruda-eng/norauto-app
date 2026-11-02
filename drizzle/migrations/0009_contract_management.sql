-- Aditivos de prazo e/ou valor
CREATE TABLE public.contract_amendments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  numero text NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('prazo','valor','prazo_valor')),
  data_assinatura date NOT NULL,
  novo_vencimento date,
  valor_acrescimo numeric NOT NULL DEFAULT 0,
  descricao text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT amend_prazo_requer_data CHECK (tipo = 'valor' OR novo_vencimento IS NOT NULL),
  CONSTRAINT amend_valor_requer_valor CHECK (tipo = 'prazo' OR valor_acrescimo <> 0)
);
CREATE INDEX contract_amendments_contract_idx ON public.contract_amendments(contract_id);
GRANT SELECT, INSERT, DELETE ON public.contract_amendments TO authenticated;
GRANT ALL ON public.contract_amendments TO service_role;
ALTER TABLE public.contract_amendments ENABLE ROW LEVEL SECURITY;
CREATE POLICY amend_select ON public.contract_amendments FOR SELECT TO authenticated
  USING (public.user_can_access_contract(auth.uid(), contract_id));
CREATE POLICY amend_insert ON public.contract_amendments FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor'));
CREATE POLICY amend_delete ON public.contract_amendments FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor'));

-- Mantém no contrato o término do aditivo vigente e a quantidade de aditivos
CREATE OR REPLACE FUNCTION public.tg_sync_contract_amendments()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid := coalesce(NEW.contract_id, OLD.contract_id);
BEGIN
  UPDATE contracts c SET
    termino_aditivo_vigente = (SELECT max(novo_vencimento) FROM contract_amendments a WHERE a.contract_id = cid),
    termos_aditivos = (SELECT count(*) FROM contract_amendments a WHERE a.contract_id = cid),
    updated_at = now()
  WHERE c.id = cid;
  RETURN NULL;
END $$;
CREATE TRIGGER trg_sync_contract_amendments
  AFTER INSERT OR DELETE ON public.contract_amendments
  FOR EACH ROW EXECUTE FUNCTION public.tg_sync_contract_amendments();

-- Reajustes aplicados (histórico imutável)
CREATE TABLE public.contract_readjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  data_aplicacao date NOT NULL,
  indice text NOT NULL,
  percentual numeric NOT NULL,
  valor_mensal_anterior numeric NOT NULL,
  valor_mensal_novo numeric NOT NULL,
  observacoes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contract_readjustments_contract_idx ON public.contract_readjustments(contract_id);
GRANT SELECT ON public.contract_readjustments TO authenticated;
GRANT ALL ON public.contract_readjustments TO service_role;
ALTER TABLE public.contract_readjustments ENABLE ROW LEVEL SECURITY;
CREATE POLICY readj_select ON public.contract_readjustments FOR SELECT TO authenticated
  USING (public.user_can_access_contract(auth.uid(), contract_id));

-- Aplica o reajuste: atualiza o valor mensal de todas as frentes ativas e registra o histórico
CREATE OR REPLACE FUNCTION public.apply_contract_readjustment(
  _contract_id uuid, _percentual numeric, _indice text, _data_aplicacao date, _observacoes text DEFAULT NULL)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); antes numeric; depois numeric; fator numeric;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Faça login para continuar'; END IF;
  IF NOT (has_role(uid,'admin') OR has_role(uid,'gestor')) THEN
    RAISE EXCEPTION 'Somente administradores e gestores podem aplicar reajustes';
  END IF;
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
    aplicacao_reajuste = 'SIM',
    indice_reajuste = _indice,
    proximo_reajuste = (_data_aplicacao + interval '1 year')::date,
    updated_at = now()
  WHERE contract_id = _contract_id AND ativo;

  SELECT coalesce(sum(valor_mensal_medio),0) INTO depois FROM billing_fronts WHERE contract_id = _contract_id AND ativo;

  UPDATE contracts SET
    proximo_reajuste = (_data_aplicacao + interval '1 year')::date,
    indice_reajuste = _indice,
    aplicacao_reajuste = 'SIM',
    situacao_reajuste = 'APLICADO ' || to_char(_data_aplicacao, 'DD/MM/YYYY') || ' (' || replace(to_char(_percentual, 'FM990D00'), '.', ',') || '%)',
    updated_at = now()
  WHERE id = _contract_id;

  INSERT INTO contract_readjustments (contract_id, data_aplicacao, indice, percentual, valor_mensal_anterior, valor_mensal_novo, observacoes, created_by)
  VALUES (_contract_id, _data_aplicacao, btrim(_indice), _percentual, antes, depois, nullif(btrim(_observacoes),''), uid);
  RETURN depois;
END $$;
REVOKE ALL ON FUNCTION public.apply_contract_readjustment(uuid, numeric, text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_contract_readjustment(uuid, numeric, text, date, text) TO authenticated;

-- Gerente geral enxerga todos os contratos (precisa ver o BM para liberar o envio)
CREATE OR REPLACE FUNCTION public.user_can_access_contract(_user_id uuid, _contract_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(_user_id,'admin')
    OR EXISTS (
      SELECT 1 FROM public.contracts c
       WHERE c.id = _contract_id
         AND (public.has_role(_user_id,'gestor') OR public.has_role(_user_id,'gerente_geral')
              OR c.gestor_id = _user_id OR c.fiscal_id = _user_id
              OR c.analista_id = _user_id OR c.fornecedor_id = _user_id)
         AND (c.organization_id IS NULL
              OR c.organization_id IN (SELECT organization_id FROM public.organization_roles WHERE user_id = _user_id)
              OR c.organization_id = (SELECT organization_id FROM public.profiles WHERE id = _user_id))
    );
$$;

CREATE OR REPLACE FUNCTION public.my_contract_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.id FROM public.contracts c
  WHERE (
      public.has_role(auth.uid(),'admin')
      OR public.has_role(auth.uid(),'gestor')
      OR public.has_role(auth.uid(),'gerente_geral')
      OR c.gestor_id = auth.uid()
      OR c.fiscal_id = auth.uid()
      OR c.analista_id = auth.uid()
      OR c.fornecedor_id = auth.uid()
    )
    AND (
      c.organization_id IS NULL
      OR public.has_role(auth.uid(),'admin')
      OR c.organization_id IN (SELECT public.my_org_ids())
    )
    AND (
      c.branch_id IS NULL
      OR public.has_role(auth.uid(),'admin')
      OR public.has_org_role(auth.uid(), c.organization_id, 'admin_master')
      OR c.branch_id IN (SELECT public.my_branch_ids())
    );
$$;

DROP POLICY IF EXISTS view_contracts_by_role ON public.contracts;
CREATE POLICY view_contracts_by_role ON public.contracts FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor') OR public.has_role(auth.uid(),'gerente_geral')
         OR gestor_id = auth.uid() OR fiscal_id = auth.uid() OR analista_id = auth.uid() OR fornecedor_id = auth.uid());