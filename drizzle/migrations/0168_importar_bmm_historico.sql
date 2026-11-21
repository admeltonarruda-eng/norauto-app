CREATE OR REPLACE FUNCTION public.importar_bmm_historico(
  _contract_id uuid, _competencia text, _periodo_inicio date, _periodo_fim date,
  _arquivo text, _bm_numero text, _itens jsonb
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid(); med record; n int; mid uuid; it jsonb; comp text := upper(btrim(_competencia));
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Faça login para continuar'; END IF;
  IF NOT (has_role(uid,'admin') OR has_role(uid,'gerente_geral')) THEN
    RAISE EXCEPTION 'Somente administrador ou gerente geral podem importar histórico de BMM';
  END IF;
  IF NOT user_can_access_contract(uid, _contract_id) THEN RAISE EXCEPTION 'Sem acesso a este contrato'; END IF;
  IF comp = '' OR _periodo_inicio IS NULL OR _periodo_fim IS NULL THEN RAISE EXCEPTION 'Informe o mês e o período do boletim'; END IF;
  IF _periodo_fim >= current_date THEN RAISE EXCEPTION 'O mês % ainda não terminou; use a importação normal', comp; END IF;
  IF coalesce(jsonb_array_length(_itens),0) = 0 THEN RAISE EXCEPTION 'O boletim não tem linhas do QQP'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_itens) e
             WHERE NOT EXISTS (SELECT 1 FROM qqp_items q WHERE q.id = (e->>'qqp_item_id')::uuid AND q.contract_id = _contract_id)) THEN
    RAISE EXCEPTION 'Há linha de QQP que não pertence a este contrato';
  END IF;

  SELECT count(*) INTO n FROM measurements WHERE contract_id = _contract_id AND upper(competencia) = comp AND status <> 'rejeitado';
  IF n > 1 THEN RAISE EXCEPTION 'Há % medições de % neste contrato; resolva antes de importar', n, comp; END IF;
  SELECT * INTO med FROM measurements WHERE contract_id = _contract_id AND upper(competencia) = comp AND status <> 'rejeitado' FOR UPDATE;
  IF FOUND THEN
    IF med.status <> 'rascunho' OR EXISTS (SELECT 1 FROM measurement_items WHERE measurement_id = med.id) THEN
      RAISE EXCEPTION 'Já existe medição de % com valores ou em aprovação; não será lançada de novo', comp;
    END IF;
    mid := med.id;
  ELSE
    INSERT INTO measurements(contract_id, competencia, periodo_inicio, periodo_fim, status, created_by, origem, origem_detalhe)
    VALUES (_contract_id, comp, _periodo_inicio, _periodo_fim, 'rascunho', uid, 'historico', 'Criada pela importação de histórico')
    RETURNING id INTO mid;
  END IF;

  FOR it IN SELECT * FROM jsonb_array_elements(_itens) LOOP
    INSERT INTO measurement_items(measurement_id, qqp_item_id, quantidade, valor, observacao)
    VALUES (mid, (it->>'qqp_item_id')::uuid, coalesce((it->>'quantidade')::numeric,0), coalesce((it->>'valor')::numeric,0),
            'BMM histórico ' || coalesce(nullif(btrim(_bm_numero),''),'') );
  END LOOP;

  PERFORM set_config('app.status_motivo', 'Importação de histórico: ' || coalesce(_arquivo,'arquivo sem nome'), true);
  UPDATE measurements SET status = 'aprovado', aprovado_gestor_em = now(), origem = 'historico',
    origem_detalhe = btrim(format('BMM %s importado como histórico de "%s"', coalesce(_bm_numero,''), coalesce(_arquivo,'')))
  WHERE id = mid;
  PERFORM set_config('app.status_motivo', '', true);
  RETURN mid;
END $$;

REVOKE ALL ON FUNCTION public.importar_bmm_historico(uuid, text, date, date, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.importar_bmm_historico(uuid, text, date, date, text, text, jsonb) TO authenticated, service_role;