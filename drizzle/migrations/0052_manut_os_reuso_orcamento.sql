-- Origem do reaproveitamento em orçamentos e fotos.
ALTER TABLE public.manut_os_orcamentos
  ADD COLUMN IF NOT EXISTS reuso_origem_os uuid REFERENCES public.manut_os(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reuso_origem_orcamento uuid REFERENCES public.manut_os_orcamentos(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reuso_origem_numero integer,
  ADD COLUMN IF NOT EXISTS reuso_base_em timestamptz;
ALTER TABLE public.manut_os_fotos
  ADD COLUMN IF NOT EXISTS reuso_origem_foto uuid REFERENCES public.manut_os_fotos(id) ON DELETE SET NULL;

-- Chave do reuso: modelo do veículo + conjunto de planos (mesma regra do módulo os-reuso no navegador).
CREATE OR REPLACE FUNCTION public.manut_reuso_chave(_modelo text, _planos text[])
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $fn$
  SELECT upper(btrim(regexp_replace(COALESCE(_modelo, ''), '\s+', ' ', 'g'))) || '|' ||
    array_to_string(ARRAY(SELECT DISTINCT upper(btrim(p)) COLLATE "C" FROM unnest(COALESCE(_planos, '{}')) AS p WHERE btrim(p) <> '' ORDER BY 1), '+')
$fn$;

-- Histórico de decisões do reuso (somente inclusão).
CREATE TABLE public.manut_os_reuso_decisoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  os_id uuid NOT NULL REFERENCES public.manut_os(id) ON DELETE CASCADE,
  origem_os_id uuid REFERENCES public.manut_os(id) ON DELETE SET NULL,
  origem_orcamento_id uuid,
  origem_numero integer,
  chave text NOT NULL,
  fornecedor text,
  decisao text NOT NULL CHECK (decisao IN ('reusar','confirmar','descartar')),
  acao text NOT NULL CHECK (acao IN ('aplicado_auto','confirmado','descartado','desfeito')),
  motivos jsonb NOT NULL DEFAULT '[]'::jsonb,
  justificativa text,
  valor numeric,
  usuario_id uuid DEFAULT auth.uid(),
  usuario_nome text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX manut_os_reuso_decisoes_chave ON public.manut_os_reuso_decisoes (chave, created_at DESC);
CREATE INDEX manut_os_reuso_decisoes_os ON public.manut_os_reuso_decisoes (os_id);
GRANT SELECT, INSERT ON public.manut_os_reuso_decisoes TO authenticated;
GRANT ALL ON public.manut_os_reuso_decisoes TO service_role;
ALTER TABLE public.manut_os_reuso_decisoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_os_reuso_decisoes_ler ON public.manut_os_reuso_decisoes FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = os_id));
CREATE POLICY manut_os_reuso_decisoes_incluir ON public.manut_os_reuso_decisoes FOR INSERT TO authenticated
  WITH CHECK (usuario_id = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = os_id));

-- Quem pode confirmar, descartar ou desfazer: quem abriu a O.S., gestor, gerente geral ou admin.
CREATE OR REPLACE FUNCTION public.manut_os_reuso_pode(_os uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $fn$
  SELECT EXISTS (SELECT 1 FROM public.manut_os WHERE id = _os AND created_by = auth.uid())
    OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'gerente_geral') OR public.has_role(auth.uid(), 'gestor')
$fn$;
REVOKE ALL ON FUNCTION public.manut_os_reuso_pode(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manut_os_reuso_pode(uuid) TO authenticated, service_role;

-- Escolha do fornecedor: o orçamento reaproveitado traz o mapa de cotação da O.S. de origem (dispensa os 3 orçamentos).
CREATE OR REPLACE FUNCTION public.tg_manut_os_orcamento_escolha()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE _qtd int; _n int;
BEGIN
  IF NEW.escolhido THEN
    _n := jsonb_array_length(COALESCE(NEW.itens, '[]'::jsonb));
    IF NOT COALESCE(OLD.escolhido, false)
       AND NOT (NEW.reuso_origem_orcamento IS NOT NULL AND current_setting('manut_os.reuso', true) = 'on') THEN
      SELECT count(*) INTO _qtd FROM public.manut_os_orcamentos WHERE os_id = NEW.os_id;
      IF _qtd < 3 THEN
        RAISE EXCEPTION 'Anexe pelo menos 3 orçamentos antes de escolher o fornecedor (há %).', _qtd;
      END IF;
    END IF;
    IF NEW.itens_aprovados IS NULL THEN
      NEW.itens_aprovados := ARRAY(SELECT generate_series(0, _n - 1));
    END IF;
    IF _n = 0 THEN NEW.itens_aprovados := '{}'::integer[];
    ELSIF cardinality(NEW.itens_aprovados) = 0 THEN
      RAISE EXCEPTION 'Selecione pelo menos um item do orçamento de %.', NEW.fornecedor;
    ELSIF EXISTS (SELECT 1 FROM unnest(NEW.itens_aprovados) AS i WHERE i < 0 OR i >= _n) THEN
      RAISE EXCEPTION 'Item selecionado não existe no orçamento de %.', NEW.fornecedor;
    END IF;
    IF NEW.aprovado_em IS NULL THEN NEW.aprovado_em := now(); END IF;
  ELSE
    NEW.itens_aprovados := NULL; NEW.oc_numero := NULL; NEW.oc_desconto := 0; NEW.oc_frete := 0; NEW.aprovado_em := NULL;
  END IF;
  RETURN NEW;
END $function$;

-- Aplica o reuso: copia orçamento, ordem de compra aprovada e fotos das peças da O.S. de origem.
CREATE OR REPLACE FUNCTION public.manut_os_reuso_aplicar(_os uuid, _origem uuid, _automatica boolean, _decisao text, _motivos jsonb, _justificativa text)
RETURNS jsonb LANGUAGE plpgsql SET search_path = public AS $fn$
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

  UPDATE public.manut_os_orcamentos SET escolhido = true, itens_aprovados = _o.itens_aprovados, oc_desconto = _o.oc_desconto,
    oc_frete = _o.oc_frete, oc_numero = 'OC-' || _a.numero, aprovado_em = now()
  WHERE id = _novo;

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

  UPDATE public.manut_os m SET oc_numero = 'OC-' || m.numero, oc_emitida_em = now(), oc_desconto = _o.oc_desconto, oc_frete = _o.oc_frete,
    orcamento_justificativa = _just,
    fornecedor = CASE WHEN COALESCE(btrim(m.fornecedor), '') = '' THEN _o.fornecedor ELSE m.fornecedor END
  WHERE m.id = _os;

  INSERT INTO public.manut_os_reuso_decisoes (os_id, origem_os_id, origem_orcamento_id, origem_numero, chave, fornecedor, decisao, acao, motivos, justificativa, valor, usuario_id, usuario_nome)
  VALUES (_os, _oo.id, _o.id, _oo.numero, _chave, _o.fornecedor, _decisao,
    CASE WHEN COALESCE(_automatica, false) THEN 'aplicado_auto' ELSE 'confirmado' END,
    COALESCE(_motivos, '[]'::jsonb), _just, _total, auth.uid(), _nome);

  RETURN jsonb_build_object('orcamento_id', _novo, 'oc_numero', 'OC-' || _a.numero, 'itens', _n_it, 'total', _total,
    'fotos', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', id, 'path', arquivo_path)) FROM public.manut_os_fotos WHERE os_id = _os AND reuso_origem_foto IS NOT NULL), '[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.manut_os_reuso_aplicar(uuid, uuid, boolean, text, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manut_os_reuso_aplicar(uuid, uuid, boolean, text, jsonb, text) TO authenticated, service_role;

-- Descarta a sugestão ou desfaz um reuso já aplicado (com motivo). Fica no histórico de exceções.
CREATE OR REPLACE FUNCTION public.manut_os_reuso_descartar(_os uuid, _origem uuid, _decisao text, _motivos jsonb, _justificativa text)
RETURNS jsonb LANGUAGE plpgsql SET search_path = public AS $fn$
DECLARE _a record; _o public.manut_os_orcamentos; _r public.manut_os_orcamentos; _acao text; _nome text; _paths text[] := '{}'; _chave text; _orig_num int;
BEGIN
  SELECT m.id, m.status, m.planos, v.modelo INTO _a FROM public.manut_os m JOIN public.manut_veiculos v ON v.id = m.veiculo_id WHERE m.id = _os;
  IF NOT FOUND THEN RAISE EXCEPTION 'O.S. não encontrada ou sem acesso.'; END IF;
  IF _a.status IN ('concluida','cancelada') THEN RAISE EXCEPTION 'A O.S. já está encerrada.'; END IF;
  IF NOT public.manut_os_reuso_pode(_os) THEN
    RAISE EXCEPTION 'Só quem abriu a O.S., gestor, gerente geral ou admin pode descartar ou desfazer o reaproveitamento.';
  END IF;
  IF length(btrim(COALESCE(_justificativa, ''))) < 5 THEN RAISE EXCEPTION 'Informe o motivo (mínimo 5 letras).'; END IF;
  IF _decisao NOT IN ('reusar','confirmar','descartar') THEN RAISE EXCEPTION 'Decisão inválida.'; END IF;
  _chave := public.manut_reuso_chave(_a.modelo, _a.planos);
  SELECT * INTO _o FROM public.manut_os_orcamentos WHERE id = _origem;
  SELECT numero INTO _orig_num FROM public.manut_os WHERE id = _o.os_id;
  SELECT * INTO _r FROM public.manut_os_orcamentos WHERE os_id = _os AND reuso_origem_orcamento = _origem ORDER BY created_at DESC LIMIT 1;
  IF FOUND THEN
    _acao := 'desfeito';
    _paths := ARRAY(SELECT f.arquivo_path FROM public.manut_os_fotos f JOIN public.manut_os_compra_itens c ON c.id = f.compra_item_id
      WHERE c.orcamento_id = _r.id AND split_part(f.arquivo_path, '/', 1) = _os::text);
    DELETE FROM public.manut_os_fotos f USING public.manut_os_compra_itens c WHERE c.id = f.compra_item_id AND c.orcamento_id = _r.id;
    DELETE FROM public.manut_os_compra_itens WHERE orcamento_id = _r.id;
    PERFORM set_config('manut_os.lote', gen_random_uuid()::text, true);
    UPDATE public.manut_os_orcamentos SET escolhido = false WHERE id = _r.id;
    DELETE FROM public.manut_os_orcamentos WHERE id = _r.id;
    IF _r.arquivo_path IS NOT NULL AND split_part(_r.arquivo_path, '/', 1) = _os::text THEN _paths := _paths || _r.arquivo_path; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.manut_os_orcamentos WHERE os_id = _os AND escolhido) THEN
      UPDATE public.manut_os SET oc_numero = NULL, oc_emitida_em = NULL, oc_desconto = 0, oc_frete = 0, orcamento_justificativa = NULL WHERE id = _os;
    END IF;
  ELSE
    _acao := 'descartado';
  END IF;
  SELECT full_name INTO _nome FROM public.profiles WHERE id = auth.uid();
  INSERT INTO public.manut_os_reuso_decisoes (os_id, origem_os_id, origem_orcamento_id, origem_numero, chave, fornecedor, decisao, acao, motivos, justificativa, valor, usuario_id, usuario_nome)
  VALUES (_os, _o.os_id, _origem, _orig_num, _chave, COALESCE(_o.fornecedor, _r.fornecedor), _decisao, _acao, COALESCE(_motivos, '[]'::jsonb),
    left(btrim(_justificativa), 500), _o.valor_total, auth.uid(), _nome);
  RETURN jsonb_build_object('acao', _acao, 'remover', to_jsonb(_paths));
END $fn$;
REVOKE ALL ON FUNCTION public.manut_os_reuso_descartar(uuid, uuid, text, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manut_os_reuso_descartar(uuid, uuid, text, jsonb, text) TO authenticated, service_role;