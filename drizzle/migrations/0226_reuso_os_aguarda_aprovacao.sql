CREATE OR REPLACE FUNCTION public.manut_os_reuso_aplicar(_os uuid, _origem uuid, _automatica boolean, _decisao text, _motivos jsonb, _justificativa text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  _a record; _oo record; _o public.manut_os_orcamentos; _c public.manut_os_compra_itens;
  _chave text; _base timestamptz; _novo uuid; _nid uuid; _exc int; _nome text; _just text; _n_it int := 0; _total numeric;
BEGIN
  SELECT m.id, m.numero, m.tipo, m.status, m.planos, v.modelo INTO _a
    FROM public.manut_os m JOIN public.manut_veiculos v ON v.id = m.veiculo_id WHERE m.id = _os;
  IF NOT FOUND THEN RAISE EXCEPTION 'O.S. não encontrada ou sem acesso.'; END IF;
  IF _a.tipo <> 'preventiva' THEN RAISE EXCEPTION 'O reaproveitamento vale só para preventiva.'; END IF;
  IF _a.status IN ('concluida','cancelada') THEN RAISE EXCEPTION 'A O.S. já está encerrada.'; END IF;
  IF _decisao NOT IN ('reusar','confirmar') THEN RAISE EXCEPTION 'Decisão inválida para reaproveitar.'; END IF;
  IF EXISTS (SELECT 1 FROM public.manut_os_orcamentos WHERE os_id = _os AND escolhido) THEN
    RAISE EXCEPTION 'Esta O.S. já tem compra aprovada.';
  END IF;
  IF NOT COALESCE(_automatica, false) AND NOT public.manut_os_reuso_pode(_os) THEN
    RAISE EXCEPTION 'Só quem abriu a O.S., gestor, gerente geral ou admin pode confirmar o reaproveitamento.';
  END IF;
  IF COALESCE(_automatica, false) AND (_decisao <> 'reusar' OR EXISTS (SELECT 1 FROM public.manut_os_orcamentos WHERE os_id = _os)) THEN
    RAISE EXCEPTION 'Esta O.S. já tem cotação própria: o reaproveitamento precisa de confirmação.';
  END IF;
  IF COALESCE(_automatica, false) AND EXISTS (SELECT 1 FROM public.manut_os_reuso_decisoes WHERE os_id = _os AND acao IN ('descartado','desfeito')) THEN
    RAISE EXCEPTION 'O reaproveitamento já foi descartado nesta O.S.: só com confirmação.';
  END IF;

  SELECT * INTO _o FROM public.manut_os_orcamentos WHERE id = _origem AND escolhido;
  IF NOT FOUND THEN RAISE EXCEPTION 'Orçamento de origem não encontrado ou não aprovado.'; END IF;
  SELECT m.id, m.numero, m.status, m.planos, v.modelo INTO _oo
    FROM public.manut_os m JOIN public.manut_veiculos v ON v.id = m.veiculo_id WHERE m.id = _o.os_id;
  IF NOT FOUND OR _oo.id = _os THEN RAISE EXCEPTION 'O.S. de origem inválida.'; END IF;
  IF _oo.status = 'cancelada' THEN RAISE EXCEPTION 'A O.S. de origem foi cancelada.'; END IF;
  _chave := public.manut_reuso_chave(_a.modelo, _a.planos);
  IF public.manut_reuso_chave(_oo.modelo, _oo.planos) <> _chave THEN
    RAISE EXCEPTION 'A O.S. de origem não é do mesmo modelo e plano.';
  END IF;
  _base := COALESCE(_o.reuso_base_em, _o.aprovado_em);
  IF _base IS NULL OR _base < now() - interval '30 days' THEN
    RAISE EXCEPTION 'O orçamento de origem foi aprovado há mais de 30 dias.';
  END IF;
  IF _o.validade IS NOT NULL AND _o.validade < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN
    RAISE EXCEPTION 'O orçamento de origem venceu em %.', to_char(_o.validade, 'DD/MM/YYYY');
  END IF;
  IF EXISTS (SELECT 1 FROM public.manut_os_cadastros WHERE tipo = 'fornecedor' AND public.nome_norm(nome) = public.nome_norm(_o.fornecedor) AND NOT ativo) THEN
    RAISE EXCEPTION 'O fornecedor % foi excluído do cadastro.', _o.fornecedor;
  END IF;
  IF COALESCE(_automatica, false) THEN
    SELECT count(*) FILTER (WHERE acao IN ('descartado','desfeito')) INTO _exc FROM (
      SELECT acao FROM public.manut_os_reuso_decisoes
      WHERE chave = _chave AND public.nome_norm(COALESCE(fornecedor, '')) = public.nome_norm(_o.fornecedor)
      ORDER BY created_at DESC LIMIT 5) d;
    IF _exc >= 2 THEN
      RAISE EXCEPTION 'O reaproveitamento precisa de confirmação: % dos últimos reusos deste modelo/plano com % foram descartados ou desfeitos.', _exc, _o.fornecedor;
    END IF;
  END IF;

  SELECT full_name INTO _nome FROM public.profiles WHERE id = auth.uid();
  _just := left(COALESCE(NULLIF(btrim(_justificativa), ''), 'Reaproveitado da O.S. nº ' || _oo.numero), 500);
  PERFORM set_config('manut_os.reuso', 'on', true);
  PERFORM set_config('manut_os.lote', gen_random_uuid()::text, true);
  PERFORM set_config('manut_os.justificativa', _just, true);

  INSERT INTO public.manut_os_orcamentos (os_id, fornecedor, cnpj, telefone, numero, data_orcamento, validade, prazo_dias, condicao_pagamento,
    valor_pecas, valor_servicos, valor_total, itens, arquivo_path, arquivo_nome, escolhido, observacao, valor_desconto, valor_frete, desconto_origem,
    garantia_pecas_dias, garantia_servicos_dias, garantia_km, garantia_obs, created_by,
    reuso_origem_os, reuso_origem_orcamento, reuso_origem_numero, reuso_base_em)
  VALUES (_os, _o.fornecedor, _o.cnpj, _o.telefone, _o.numero, _o.data_orcamento, _o.validade, _o.prazo_dias, _o.condicao_pagamento,
    _o.valor_pecas, _o.valor_servicos, _o.valor_total, _o.itens, _o.arquivo_path, _o.arquivo_nome, false,
    'Reaproveitado da O.S. nº ' || _oo.numero, _o.valor_desconto, _o.valor_frete, _o.desconto_origem,
    _o.garantia_pecas_dias, _o.garantia_servicos_dias, _o.garantia_km, _o.garantia_obs, auth.uid(),
    _oo.id, _o.id, _oo.numero, _base)
  RETURNING id INTO _novo;

  -- Entra como rascunho: a OC só sai após nova conferência e aprovação (manut_os_aprovar_orcamentos).

  FOR _c IN SELECT * FROM public.manut_os_compra_itens WHERE orcamento_id = _o.id ORDER BY ordem, created_at LOOP
    INSERT INTO public.manut_os_compra_itens (os_id, orcamento_id, orcamento_item, tipo, codigo, descricao, quantidade, unidade, valor_unitario, ordem)
    VALUES (_os, _novo, _c.orcamento_item, _c.tipo, _c.codigo, _c.descricao, _c.quantidade, _c.unidade, _c.valor_unitario, _c.ordem)
    RETURNING id INTO _nid;
    _n_it := _n_it + 1;
    INSERT INTO public.manut_os_fotos (os_id, compra_item_id, momento, arquivo_path, legenda, created_by, reuso_origem_foto)
    SELECT _os, _nid, f.momento, f.arquivo_path, f.legenda, auth.uid(), f.id
    FROM public.manut_os_fotos f WHERE f.compra_item_id = _c.id ORDER BY f.created_at;
  END LOOP;

  SELECT round(COALESCE(sum(quantidade * valor_unitario), 0) - _o.oc_desconto + _o.oc_frete, 2) INTO _total
  FROM public.manut_os_compra_itens WHERE orcamento_id = _novo;

  UPDATE public.manut_os m SET
    fornecedor = CASE WHEN COALESCE(btrim(m.fornecedor), '') = '' THEN _o.fornecedor ELSE m.fornecedor END
  WHERE m.id = _os;

  INSERT INTO public.manut_os_reuso_decisoes (os_id, origem_os_id, origem_orcamento_id, origem_numero, chave, fornecedor, decisao, acao, motivos, justificativa, valor, usuario_id, usuario_nome)
  VALUES (_os, _oo.id, _o.id, _oo.numero, _chave, _o.fornecedor, _decisao,
    CASE WHEN COALESCE(_automatica, false) THEN 'aplicado_auto' ELSE 'confirmado' END,
    COALESCE(_motivos, '[]'::jsonb), _just, _total, auth.uid(), _nome);

  RETURN jsonb_build_object('orcamento_id', _novo, 'oc_numero', NULL, 'aguardando_aprovacao', true, 'itens', _n_it, 'total', _total,
    'fotos', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', id, 'path', arquivo_path)) FROM public.manut_os_fotos WHERE os_id = _os AND reuso_origem_foto IS NOT NULL), '[]'::jsonb));
END $function$;