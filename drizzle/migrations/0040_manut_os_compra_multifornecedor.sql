-- Ordem de compra montada com orçamentos completos ou parciais, de um ou mais fornecedores, com histórico das aprovações.

ALTER TABLE public.manut_os_orcamentos
  ADD COLUMN IF NOT EXISTS itens_aprovados integer[],
  ADD COLUMN IF NOT EXISTS oc_numero text,
  ADD COLUMN IF NOT EXISTS oc_desconto numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS oc_frete numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS aprovado_em timestamptz;
ALTER TABLE public.manut_os_orcamentos
  ADD CONSTRAINT manut_os_orcamentos_oc_ajustes_ok CHECK (oc_desconto >= 0 AND oc_frete >= 0);
COMMENT ON COLUMN public.manut_os_orcamentos.escolhido IS 'Orçamento aprovado (total ou em parte) na ordem de compra. Vários por O.S. quando a compra é dividida entre fornecedores.';
COMMENT ON COLUMN public.manut_os_orcamentos.itens_aprovados IS 'Posições (0..n-1) de itens[] aprovadas; todas = completo, algumas = parcial; vazio quando o orçamento não tem itens. Só via manut_os_aprovar_orcamentos.';
COMMENT ON COLUMN public.manut_os_orcamentos.oc_numero IS 'Número da ordem de compra deste fornecedor (OC-<nº O.S.> ou OC-<nº O.S.>-<n> quando há mais de um fornecedor).';
COMMENT ON COLUMN public.manut_os_orcamentos.oc_desconto IS 'Desconto aprovado para este fornecedor na ordem de compra (parcial = proporcional aos itens escolhidos).';
COMMENT ON COLUMN public.manut_os_orcamentos.oc_frete IS 'Frete aprovado para este fornecedor na ordem de compra.';

-- Agora pode haver mais de um orçamento aprovado por O.S.
DROP INDEX IF EXISTS public.manut_os_orcamentos_um_escolhido;

ALTER TABLE public.manut_os_compra_itens ADD COLUMN IF NOT EXISTS orcamento_item integer;
COMMENT ON COLUMN public.manut_os_compra_itens.orcamento_item IS 'Posição do item no orçamento de origem (itens[]); -1/-2 = peças/serviços de orçamento sem itens; NULL = incluído à mão.';
COMMENT ON COLUMN public.manut_os.oc_desconto IS 'Desconto total aprovado na ordem de compra (soma dos fornecedores aprovados).';
COMMENT ON COLUMN public.manut_os.oc_frete IS 'Frete total aprovado na ordem de compra (soma dos fornecedores aprovados).';

-- Aprovações antigas (um orçamento escolhido) passam a ser "completo".
UPDATE public.manut_os_orcamentos o
SET itens_aprovados = ARRAY(SELECT generate_series(0, jsonb_array_length(o.itens) - 1)),
    oc_numero = m.oc_numero, oc_desconto = COALESCE(m.oc_desconto, 0), oc_frete = COALESCE(m.oc_frete, 0), aprovado_em = m.oc_emitida_em
FROM public.manut_os m
WHERE m.id = o.os_id AND o.escolhido AND o.itens_aprovados IS NULL;
UPDATE public.manut_os_compra_itens c
SET orcamento_item = c.ordem
FROM public.manut_os_orcamentos o
WHERE o.id = c.orcamento_id AND c.orcamento_item IS NULL AND c.ordem < jsonb_array_length(o.itens)
  AND btrim(o.itens -> c.ordem ->> 'descricao') = c.descricao;

-- Histórico (somente leitura para o app; gravado só pelos gatilhos).
CREATE TABLE public.manut_os_compra_historico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  os_id uuid NOT NULL REFERENCES public.manut_os(id) ON DELETE CASCADE,
  orcamento_id uuid REFERENCES public.manut_os_orcamentos(id) ON DELETE SET NULL,
  lote uuid,
  acao text NOT NULL CHECK (acao IN ('incluido','excluido','aprovado','retirado','ajuste')),
  fornecedor text NOT NULL,
  aprovacao text CHECK (aprovacao IS NULL OR aprovacao IN ('completo','parcial')),
  itens jsonb NOT NULL DEFAULT '[]'::jsonb,
  qtd_itens integer,
  qtd_itens_orcamento integer,
  valor_itens numeric(14,2),
  desconto numeric(14,2),
  frete numeric(14,2),
  total numeric(14,2),
  oc_numero text,
  justificativa text,
  arquivo_nome text,
  usuario_id uuid,
  usuario_nome text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX manut_os_compra_historico_os_idx ON public.manut_os_compra_historico(os_id, created_at);
GRANT SELECT ON public.manut_os_compra_historico TO authenticated;
GRANT ALL ON public.manut_os_compra_historico TO service_role;
ALTER TABLE public.manut_os_compra_historico ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_os_compra_historico_ler ON public.manut_os_compra_historico FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = manut_os_compra_historico.os_id));

-- Valor das peças e serviços escolhidos de um orçamento (mesma conta do navegador: qtd × unitário, arredondado por item).
CREATE OR REPLACE FUNCTION public.manut_os_orc_bruto_sel(_itens jsonb, _pecas numeric, _servicos numeric, _sel integer[])
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE
    WHEN _sel IS NULL THEN 0
    WHEN jsonb_array_length(COALESCE(_itens, '[]'::jsonb)) = 0 THEN round(COALESCE(_pecas, 0) + COALESCE(_servicos, 0), 2)
    ELSE COALESCE((
      SELECT sum(round(GREATEST(COALESCE((x->>'quantidade')::numeric, 1), 0.001) * GREATEST(COALESCE((x->>'valor_unitario')::numeric, 0), 0), 2))
      FROM jsonb_array_elements(_itens) WITH ORDINALITY AS t(x, ord)
      WHERE (ord - 1)::int = ANY(_sel)), 0)
  END
$$;
REVOKE EXECUTE ON FUNCTION public.manut_os_orc_bruto_sel(jsonb, numeric, numeric, integer[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manut_os_orc_bruto_sel(jsonb, numeric, numeric, integer[]) TO authenticated, service_role;

-- Aprovação: mínimo de 3 orçamentos na cotação e itens válidos (a regra de preço/justificativa fica na RPC, que vê a seleção inteira).
CREATE OR REPLACE FUNCTION public.tg_manut_os_orcamento_escolha()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _qtd int; _n int;
BEGIN
  IF NEW.escolhido THEN
    _n := jsonb_array_length(COALESCE(NEW.itens, '[]'::jsonb));
    IF NOT COALESCE(OLD.escolhido, false) THEN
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
END $$;

-- Histórico de cada orçamento (incluído, excluído, aprovado completo/parcial, retirado, desconto/frete ajustado) e soma na O.S.
CREATE OR REPLACE FUNCTION public.tg_manut_os_compra_historico()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _r public.manut_os_orcamentos; _acao text; _sel integer[]; _n int; _bruto numeric; _desc numeric; _frete numeric;
  _lote uuid; _just text; _nome text;
BEGIN
  _lote := NULLIF(current_setting('manut_os.lote', true), '')::uuid;
  _just := NULLIF(current_setting('manut_os.justificativa', true), '');
  SELECT full_name INTO _nome FROM public.profiles WHERE id = auth.uid();
  IF TG_OP = 'INSERT' THEN
    _r := NEW; _acao := 'incluido';
  ELSIF TG_OP = 'DELETE' THEN
    -- Exclusão em cascata da própria O.S.: nada a registrar.
    IF NOT EXISTS (SELECT 1 FROM public.manut_os WHERE id = OLD.os_id) THEN RETURN OLD; END IF;
    _r := OLD; _acao := 'excluido';
  ELSE
    IF NEW.escolhido IS NOT DISTINCT FROM OLD.escolhido AND NEW.itens_aprovados IS NOT DISTINCT FROM OLD.itens_aprovados
       AND NEW.oc_desconto IS NOT DISTINCT FROM OLD.oc_desconto AND NEW.oc_frete IS NOT DISTINCT FROM OLD.oc_frete THEN
      RETURN NEW;
    END IF;
    IF NOT NEW.escolhido AND NOT OLD.escolhido THEN RETURN NEW; END IF;
    IF NOT NEW.escolhido THEN _r := OLD; _acao := 'retirado';
    ELSIF NOT OLD.escolhido OR NEW.itens_aprovados IS DISTINCT FROM OLD.itens_aprovados THEN _r := NEW; _acao := 'aprovado';
    ELSE _r := NEW; _acao := 'ajuste';
    END IF;
  END IF;

  _n := jsonb_array_length(COALESCE(_r.itens, '[]'::jsonb));
  IF _acao IN ('incluido','excluido') THEN
    _sel := ARRAY(SELECT generate_series(0, _n - 1));
    _bruto := round(_r.valor_pecas + _r.valor_servicos, 2); _desc := _r.valor_desconto; _frete := _r.valor_frete;
  ELSE
    _sel := _r.itens_aprovados;
    _bruto := public.manut_os_orc_bruto_sel(_r.itens, _r.valor_pecas, _r.valor_servicos, _sel);
    _desc := _r.oc_desconto; _frete := _r.oc_frete;
  END IF;

  INSERT INTO public.manut_os_compra_historico (os_id, orcamento_id, lote, acao, fornecedor, aprovacao, itens, qtd_itens, qtd_itens_orcamento,
    valor_itens, desconto, frete, total, oc_numero, justificativa, arquivo_nome, usuario_id, usuario_nome)
  VALUES (_r.os_id, CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE _r.id END, _lote, _acao, _r.fornecedor,
    CASE WHEN _acao IN ('aprovado','retirado','ajuste') THEN CASE WHEN _n = 0 OR cardinality(_sel) >= _n THEN 'completo' ELSE 'parcial' END END,
    COALESCE((SELECT jsonb_agg(x ORDER BY ord) FROM jsonb_array_elements(COALESCE(_r.itens, '[]'::jsonb)) WITH ORDINALITY AS t(x, ord) WHERE (ord - 1)::int = ANY(_sel)), '[]'::jsonb),
    cardinality(_sel), _n, _bruto, _desc, _frete, round(_bruto - _desc + _frete, 2), _r.oc_numero,
    CASE WHEN _acao = 'aprovado' THEN _just END, _r.arquivo_nome, auth.uid(), _nome);

  -- Desconto e frete totais da O.S. = soma dos fornecedores aprovados.
  IF TG_OP = 'UPDATE' AND _acao = 'ajuste' THEN
    UPDATE public.manut_os m SET
      oc_desconto = (SELECT COALESCE(sum(oc_desconto), 0) FROM public.manut_os_orcamentos WHERE os_id = m.id AND escolhido),
      oc_frete = (SELECT COALESCE(sum(oc_frete), 0) FROM public.manut_os_orcamentos WHERE os_id = m.id AND escolhido)
    WHERE m.id = NEW.os_id;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
REVOKE EXECUTE ON FUNCTION public.tg_manut_os_compra_historico() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS manut_os_compra_historico_log ON public.manut_os_orcamentos;
CREATE TRIGGER manut_os_compra_historico_log AFTER INSERT OR UPDATE OR DELETE ON public.manut_os_orcamentos
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_compra_historico();

-- Monta a ordem de compra com o que foi selecionado: [{ "orcamento_id": uuid, "itens": [posições] }, ...]. Lista vazia = retira a aprovação.
-- Total aprovado (todos os fornecedores) acima do menor orçamento completo exige justificativa.
CREATE OR REPLACE FUNCTION public.manut_os_aprovar_orcamentos(_os uuid, _selecao jsonb, _justificativa text)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  _num bigint; _qtd int; _menor numeric; _n int; _i int := 0; _total numeric := 0; _ids uuid[];
  _s jsonb; _o public.manut_os_orcamentos; _sel integer[]; _bruto numeric; _desc numeric; _frete numeric; _base numeric; _m int;
  _just text := NULLIF(btrim(COALESCE(_justificativa, '')), '');
BEGIN
  SELECT numero INTO _num FROM public.manut_os WHERE id = _os;
  IF NOT FOUND THEN RAISE EXCEPTION 'O.S. não encontrada.'; END IF;
  IF _selecao IS NULL OR jsonb_typeof(_selecao) <> 'array' THEN RAISE EXCEPTION 'Seleção inválida.'; END IF;
  _n := jsonb_array_length(_selecao);
  _ids := ARRAY(SELECT (e->>'orcamento_id')::uuid FROM jsonb_array_elements(_selecao) AS e);
  IF cardinality(_ids) <> (SELECT count(DISTINCT x) FROM unnest(_ids) AS x) THEN RAISE EXCEPTION 'O mesmo orçamento aparece duas vezes na seleção.'; END IF;
  SELECT count(*), min(valor_total) INTO _qtd, _menor FROM public.manut_os_orcamentos WHERE os_id = _os;
  IF _n > 0 AND _qtd < 3 THEN RAISE EXCEPTION 'Anexe pelo menos 3 orçamentos antes de escolher o fornecedor (há %).', _qtd; END IF;

  -- 1) confere a seleção e soma o total aprovado
  FOR _s IN SELECT e FROM jsonb_array_elements(_selecao) AS e LOOP
    SELECT * INTO _o FROM public.manut_os_orcamentos WHERE id = (_s->>'orcamento_id')::uuid AND os_id = _os;
    IF NOT FOUND THEN RAISE EXCEPTION 'Orçamento não pertence a esta O.S.'; END IF;
    _m := jsonb_array_length(_o.itens);
    _sel := ARRAY(SELECT DISTINCT v::int FROM jsonb_array_elements_text(COALESCE(_s->'itens', '[]'::jsonb)) AS v ORDER BY 1);
    IF _m = 0 THEN _sel := '{}';
    ELSIF cardinality(_sel) = 0 THEN RAISE EXCEPTION 'Selecione pelo menos um item do orçamento de %.', _o.fornecedor;
    ELSIF EXISTS (SELECT 1 FROM unnest(_sel) AS x WHERE x < 0 OR x >= _m) THEN RAISE EXCEPTION 'Item selecionado não existe no orçamento de %.', _o.fornecedor;
    END IF;
    _bruto := public.manut_os_orc_bruto_sel(_o.itens, _o.valor_pecas, _o.valor_servicos, _sel);
    _base := _o.valor_pecas + _o.valor_servicos;
    IF _o.escolhido AND _o.itens_aprovados = _sel THEN _desc := _o.oc_desconto; _frete := _o.oc_frete;
    ELSIF _m = 0 OR cardinality(_sel) = _m THEN _desc := _o.valor_desconto; _frete := _o.valor_frete;
    ELSE _desc := CASE WHEN _base > 0 THEN round(_o.valor_desconto * _bruto / _base, 2) ELSE 0 END; _frete := _o.valor_frete;
    END IF;
    _total := _total + _bruto - LEAST(_desc, _bruto) + _frete;
  END LOOP;
  IF _n > 0 AND _total > _menor + 0.009 AND _just IS NULL THEN
    RAISE EXCEPTION 'O total aprovado (%) está acima do menor orçamento (%): informe a justificativa da escolha.', to_char(_total, 'FM999G999G990D00'), to_char(_menor, 'FM999G999G990D00');
  END IF;

  PERFORM set_config('manut_os.lote', gen_random_uuid()::text, true);
  PERFORM set_config('manut_os.justificativa', COALESCE(_just, ''), true);
  UPDATE public.manut_os SET orcamento_justificativa = _just WHERE id = _os;

  -- 2) fornecedores que saíram: aprovação retirada, linhas copiadas saem, linhas incluídas à mão ficam como avulsas
  UPDATE public.manut_os_orcamentos SET escolhido = false WHERE os_id = _os AND escolhido AND NOT (id = ANY(_ids));
  DELETE FROM public.manut_os_compra_itens WHERE os_id = _os AND orcamento_id IS NOT NULL AND orcamento_item IS NOT NULL AND NOT (orcamento_id = ANY(_ids));
  UPDATE public.manut_os_compra_itens SET orcamento_id = NULL WHERE os_id = _os AND orcamento_id IS NOT NULL AND NOT (orcamento_id = ANY(_ids));

  -- 3) aprova cada fornecedor (na ordem em que os orçamentos foram lançados) e copia só os itens escolhidos
  FOR _s IN SELECT e FROM jsonb_array_elements(_selecao) AS e JOIN public.manut_os_orcamentos r ON r.id = (e->>'orcamento_id')::uuid ORDER BY r.created_at, r.id LOOP
    _i := _i + 1;
    SELECT * INTO _o FROM public.manut_os_orcamentos WHERE id = (_s->>'orcamento_id')::uuid;
    _m := jsonb_array_length(_o.itens);
    _sel := CASE WHEN _m = 0 THEN '{}'::integer[] ELSE ARRAY(SELECT DISTINCT v::int FROM jsonb_array_elements_text(COALESCE(_s->'itens', '[]'::jsonb)) AS v ORDER BY 1) END;
    _bruto := public.manut_os_orc_bruto_sel(_o.itens, _o.valor_pecas, _o.valor_servicos, _sel);
    _base := _o.valor_pecas + _o.valor_servicos;
    IF _o.escolhido AND _o.itens_aprovados = _sel THEN _desc := _o.oc_desconto; _frete := _o.oc_frete;
    ELSIF _m = 0 OR cardinality(_sel) = _m THEN _desc := _o.valor_desconto; _frete := _o.valor_frete;
    ELSE _desc := CASE WHEN _base > 0 THEN round(_o.valor_desconto * _bruto / _base, 2) ELSE 0 END; _frete := _o.valor_frete;
    END IF;
    UPDATE public.manut_os_orcamentos SET
      escolhido = true, itens_aprovados = _sel, oc_desconto = LEAST(_desc, _bruto), oc_frete = _frete,
      oc_numero = CASE WHEN _n = 1 THEN 'OC-' || _num ELSE 'OC-' || _num || '-' || _i END,
      aprovado_em = CASE WHEN escolhido AND itens_aprovados = _sel THEN aprovado_em ELSE now() END
    WHERE id = _o.id;
    IF _m = 0 THEN
      INSERT INTO public.manut_os_compra_itens (os_id, orcamento_id, orcamento_item, tipo, descricao, quantidade, unidade, valor_unitario, ordem)
      SELECT _os, _o.id, v.pos, v.tipo, v.descr, 1, 'VB', v.valor, _i * 1000 + abs(v.pos)
      FROM (VALUES (-1, 'peca', 'Peças conforme orçamento' || COALESCE(' nº ' || _o.numero, ''), _o.valor_pecas),
                   (-2, 'servico', 'Serviços conforme orçamento' || COALESCE(' nº ' || _o.numero, ''), _o.valor_servicos)) AS v(pos, tipo, descr, valor)
      WHERE v.valor > 0 AND NOT EXISTS (SELECT 1 FROM public.manut_os_compra_itens c WHERE c.orcamento_id = _o.id AND c.orcamento_item = v.pos);
    ELSE
      DELETE FROM public.manut_os_compra_itens WHERE orcamento_id = _o.id AND orcamento_item IS NOT NULL AND NOT (orcamento_item = ANY(_sel));
      INSERT INTO public.manut_os_compra_itens (os_id, orcamento_id, orcamento_item, tipo, codigo, descricao, quantidade, unidade, valor_unitario, ordem)
      SELECT _os, _o.id, (ord - 1)::int,
        CASE WHEN x->>'tipo' = 'servico' THEN 'servico' ELSE 'peca' END,
        NULLIF(x->>'codigo', ''),
        COALESCE(NULLIF(btrim(x->>'descricao'), ''), 'Item sem descrição'),
        GREATEST(COALESCE((x->>'quantidade')::numeric, 1), 0.001),
        COALESCE(NULLIF(x->>'unidade', ''), 'UN'),
        GREATEST(COALESCE((x->>'valor_unitario')::numeric, 0), 0),
        _i * 1000 + ord::int
      FROM jsonb_array_elements(_o.itens) WITH ORDINALITY AS t(x, ord)
      WHERE (ord - 1)::int = ANY(_sel)
        AND NOT EXISTS (SELECT 1 FROM public.manut_os_compra_itens c WHERE c.orcamento_id = _o.id AND c.orcamento_item = (ord - 1)::int);
    END IF;
  END LOOP;

  UPDATE public.manut_os m SET
    oc_numero = CASE WHEN _n > 0 THEN 'OC-' || _num END,
    oc_emitida_em = CASE WHEN _n > 0 THEN now() END,
    oc_desconto = (SELECT COALESCE(sum(oc_desconto), 0) FROM public.manut_os_orcamentos WHERE os_id = m.id AND escolhido),
    oc_frete = (SELECT COALESCE(sum(oc_frete), 0) FROM public.manut_os_orcamentos WHERE os_id = m.id AND escolhido),
    fornecedor = CASE WHEN _n = 1 AND COALESCE(btrim(m.fornecedor), '') = '' THEN (SELECT fornecedor FROM public.manut_os_orcamentos WHERE id = _ids[1]) ELSE m.fornecedor END
  WHERE m.id = _os;
  RETURN CASE WHEN _n > 0 THEN 'OC-' || _num ELSE NULL END;
END $$;
REVOKE EXECUTE ON FUNCTION public.manut_os_aprovar_orcamentos(uuid, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manut_os_aprovar_orcamentos(uuid, jsonb, text) TO authenticated;

-- Função antiga (um fornecedor, orçamento inteiro) passa a usar a nova regra.
CREATE OR REPLACE FUNCTION public.manut_os_escolher_orcamento(_orcamento uuid, _justificativa text, _copiar_itens boolean DEFAULT true)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE _o public.manut_os_orcamentos;
BEGIN
  SELECT * INTO _o FROM public.manut_os_orcamentos WHERE id = _orcamento;
  IF NOT FOUND THEN RAISE EXCEPTION 'Orçamento não encontrado.'; END IF;
  RETURN public.manut_os_aprovar_orcamentos(_o.os_id,
    jsonb_build_array(jsonb_build_object('orcamento_id', _o.id, 'itens', (SELECT COALESCE(jsonb_agg(g), '[]'::jsonb) FROM generate_series(0, jsonb_array_length(_o.itens) - 1) AS g))),
    _justificativa);
END $$;
COMMENT ON FUNCTION public.manut_os_escolher_orcamento(uuid, text, boolean) IS 'DEPRECATED: replaced by manut_os_aprovar_orcamentos (complete or partial quotes, several suppliers).';
REVOKE EXECUTE ON FUNCTION public.manut_os_escolher_orcamento(uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manut_os_escolher_orcamento(uuid, text, boolean) TO authenticated;