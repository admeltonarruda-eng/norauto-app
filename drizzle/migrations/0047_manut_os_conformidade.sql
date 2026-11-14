-- Matriz de responsabilidade de manutenção por contrato (cláusula, limite de valor, alçada, quem paga cada natureza)
ALTER TABLE public.contracts
  ADD COLUMN manut_clausula text,
  ADD COLUMN manut_limite_valor numeric,
  ADD COLUMN manut_alcada text,
  ADD COLUMN manut_matriz jsonb;

-- O.S.: identificação/rateio, responsabilidade contratual, local de execução e autorização, alçada e aceite técnico
ALTER TABLE public.manut_os
  ADD COLUMN locacao_contrato text,
  ADD COLUMN centro_custo text,
  ADD COLUMN responsavel_locacao text,
  ADD COLUMN natureza_despesa text CHECK (natureza_despesa IN ('preventiva_locador','corretiva_uso','desgaste_natural','mau_uso','sinistro','pneus','combustivel','outro')),
  ADD COLUMN responsavel_pagamento text CHECK (responsavel_pagamento IN ('locador','locatario','seguradora','terceiro','compartilhado')),
  ADD COLUMN base_contratual text,
  ADD COLUMN limite_alcada numeric CHECK (limite_alcada IS NULL OR limite_alcada >= 0),
  ADD COLUMN alcada_aprovado_por text,
  ADD COLUMN alcada_aprovado_em timestamptz,
  ADD COLUMN local_execucao text CHECK (local_execucao IN ('oficina_credenciada','oficina_norauto','estrutura_cliente','campo')),
  ADD COLUMN autorizacao_por text,
  ADD COLUMN autorizacao_em date,
  ADD COLUMN aceite_parecer text CHECK (aceite_parecer IN ('aprovado','aprovado_ressalva','reprovado')),
  ADD COLUMN aceite_obs text,
  ADD COLUMN aceite_por text,
  ADD COLUMN aceite_em timestamptz;

-- Checklist: resultado e medição/evidência por item ("Feito" não é evidência)
ALTER TABLE public.manut_os_itens
  ADD COLUMN resultado text CHECK (resultado IN ('conforme','ajustado','substituido','nao_conforme','nao_aplicavel')),
  ADD COLUMN medicao text;

-- Garantia por orçamento/fornecedor (0 = sem garantia, declarado)
ALTER TABLE public.manut_os_orcamentos
  ADD COLUMN garantia_pecas_dias integer CHECK (garantia_pecas_dias IS NULL OR garantia_pecas_dias >= 0),
  ADD COLUMN garantia_servicos_dias integer CHECK (garantia_servicos_dias IS NULL OR garantia_servicos_dias >= 0),
  ADD COLUMN garantia_km integer CHECK (garantia_km IS NULL OR garantia_km >= 0),
  ADD COLUMN garantia_obs text;

-- Peças instaladas: número de série e lote
ALTER TABLE public.manut_os_compra_itens
  ADD COLUMN numero_serie text,
  ADD COLUMN lote text;

-- Nota fiscal e pagamento por ordem de compra (um por fornecedor aprovado)
CREATE TABLE public.manut_os_fiscal (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  os_id uuid NOT NULL REFERENCES public.manut_os(id) ON DELETE CASCADE,
  orcamento_id uuid REFERENCES public.manut_os_orcamentos(id) ON DELETE SET NULL,
  fornecedor text NOT NULL,
  cnpj text,
  oc_numero text,
  nf_numero text,
  nf_serie text,
  nf_chave text,
  nf_emissao date,
  nf_valor numeric CHECK (nf_valor IS NULL OR nf_valor >= 0),
  nf_arquivo_path text,
  nf_arquivo_nome text,
  pagamento_condicao text,
  pagamento_vencimento date,
  pagamento_data date,
  pagamento_forma text,
  pagamento_valor numeric CHECK (pagamento_valor IS NULL OR pagamento_valor >= 0),
  comprovante_path text,
  comprovante_nome text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (orcamento_id)
);
CREATE INDEX manut_os_fiscal_os_idx ON public.manut_os_fiscal (os_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.manut_os_fiscal TO authenticated;
GRANT ALL ON public.manut_os_fiscal TO service_role;
ALTER TABLE public.manut_os_fiscal ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_os_fiscal_filial ON public.manut_os_fiscal FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = manut_os_fiscal.os_id))
  WITH CHECK (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = manut_os_fiscal.os_id));

-- NF trava com a O.S.; pagamento e comprovante continuam editáveis depois de concluída (não se cancelada)
CREATE OR REPLACE FUNCTION public.tg_manut_os_fiscal_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _st text;
BEGIN
  SELECT status INTO _st FROM public.manut_os WHERE id = COALESCE(NEW.os_id, OLD.os_id);
  IF _st = 'cancelada' THEN RAISE EXCEPTION 'A O.S. está cancelada — nota fiscal e pagamento não podem ser alterados.'; END IF;
  IF TG_OP = 'UPDATE' AND NEW.os_id IS DISTINCT FROM OLD.os_id THEN RAISE EXCEPTION 'O registro fiscal não pode mudar de O.S.'; END IF;
  IF _st = 'concluida' THEN
    IF TG_OP <> 'UPDATE' THEN RAISE EXCEPTION 'A O.S. já está concluída — a nota fiscal não pode mais ser incluída ou excluída.'; END IF;
    IF (NEW.fornecedor, NEW.cnpj, NEW.oc_numero, NEW.nf_numero, NEW.nf_serie, NEW.nf_chave, NEW.nf_emissao, NEW.nf_valor, NEW.nf_arquivo_path, NEW.nf_arquivo_nome, NEW.pagamento_condicao, NEW.pagamento_vencimento, NEW.orcamento_id)
       IS DISTINCT FROM (OLD.fornecedor, OLD.cnpj, OLD.oc_numero, OLD.nf_numero, OLD.nf_serie, OLD.nf_chave, OLD.nf_emissao, OLD.nf_valor, OLD.nf_arquivo_path, OLD.nf_arquivo_nome, OLD.pagamento_condicao, OLD.pagamento_vencimento, OLD.orcamento_id) THEN
      RAISE EXCEPTION 'A O.S. já está concluída — só a baixa do pagamento (data, forma, valor e comprovante) pode ser registrada.';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' THEN NEW.updated_at := now(); END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER manut_os_fiscal_guard BEFORE INSERT OR UPDATE OR DELETE ON public.manut_os_fiscal
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_fiscal_guard();

-- Na abertura: contrato de locação do ativo, natureza sugerida e termos de manutenção do contrato
CREATE OR REPLACE FUNCTION public.tg_manut_os_conformidade_ins()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c public.contracts; _v public.manut_veiculos;
BEGIN
  SELECT * INTO _v FROM public.manut_veiculos WHERE id = NEW.veiculo_id;
  NEW.locacao_contrato := COALESCE(NULLIF(btrim(NEW.locacao_contrato), ''), _v.locacao_contrato);
  NEW.natureza_despesa := COALESCE(NEW.natureza_despesa, CASE
    WHEN NEW.tipo = 'preventiva' THEN 'preventiva_locador'
    WHEN NEW.sinistro OR NEW.causa = 'acidente' THEN 'sinistro'
    WHEN NEW.causa = 'mau_uso' THEN 'mau_uso'
    WHEN NEW.causa = 'desgaste' THEN 'desgaste_natural'
    ELSE 'corretiva_uso' END);
  IF NEW.contract_id IS NOT NULL THEN
    SELECT * INTO _c FROM public.contracts WHERE id = NEW.contract_id;
    NEW.base_contratual := COALESCE(NULLIF(btrim(NEW.base_contratual), ''), _c.manut_clausula);
    NEW.limite_alcada := COALESCE(NEW.limite_alcada, _c.manut_limite_valor);
    IF NEW.responsavel_pagamento IS NULL AND _c.manut_matriz ? NEW.natureza_despesa
       AND _c.manut_matriz->>NEW.natureza_despesa IN ('locador','locatario','seguradora','terceiro','compartilhado') THEN
      NEW.responsavel_pagamento := _c.manut_matriz->>NEW.natureza_despesa;
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.tg_manut_os_conformidade_ins() FROM PUBLIC, anon, authenticated;
-- nome "zz" para rodar depois do trigger que grava o contrato da O.S.
CREATE TRIGGER manut_os_zz_conformidade_ins BEFORE INSERT ON public.manut_os
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_conformidade_ins();

-- O.S. existentes: contrato de locação do veículo e natureza sugerida
UPDATE public.manut_os o SET locacao_contrato = v.locacao_contrato
  FROM public.manut_veiculos v WHERE v.id = o.veiculo_id AND o.locacao_contrato IS NULL AND v.locacao_contrato IS NOT NULL;
UPDATE public.manut_os SET natureza_despesa = CASE
    WHEN tipo = 'preventiva' THEN 'preventiva_locador'
    WHEN sinistro OR causa = 'acidente' THEN 'sinistro'
    WHEN causa = 'mau_uso' THEN 'mau_uso'
    WHEN causa = 'desgaste' THEN 'desgaste_natural'
    ELSE 'corretiva_uso' END
  WHERE natureza_despesa IS NULL AND status IN ('aberta','em_execucao');

-- Conclusão: mesmas pendências do módulo os-conformidade; dados contratuais e aceite travam depois de encerrada
CREATE OR REPLACE FUNCTION public.tg_manut_os_conformidade_conclusao()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _falta text[] := '{}'; _n int; _total numeric; _o record; _f public.manut_os_fiscal;
BEGIN
  IF OLD.status IN ('concluida','cancelada') AND (
       NEW.natureza_despesa IS DISTINCT FROM OLD.natureza_despesa OR NEW.responsavel_pagamento IS DISTINCT FROM OLD.responsavel_pagamento
    OR NEW.base_contratual IS DISTINCT FROM OLD.base_contratual OR NEW.limite_alcada IS DISTINCT FROM OLD.limite_alcada
    OR NEW.alcada_aprovado_por IS DISTINCT FROM OLD.alcada_aprovado_por OR NEW.local_execucao IS DISTINCT FROM OLD.local_execucao
    OR NEW.autorizacao_por IS DISTINCT FROM OLD.autorizacao_por OR NEW.autorizacao_em IS DISTINCT FROM OLD.autorizacao_em
    OR NEW.aceite_parecer IS DISTINCT FROM OLD.aceite_parecer OR NEW.aceite_obs IS DISTINCT FROM OLD.aceite_obs
    OR NEW.centro_custo IS DISTINCT FROM OLD.centro_custo OR NEW.responsavel_locacao IS DISTINCT FROM OLD.responsavel_locacao
    OR NEW.locacao_contrato IS DISTINCT FROM OLD.locacao_contrato) THEN
    RAISE EXCEPTION 'A O.S. já está encerrada — responsabilidade contratual, rateio e aceite não podem mais ser alterados.';
  END IF;

  IF NEW.status = 'concluida' AND OLD.status IS DISTINCT FROM 'concluida' THEN
    IF NEW.natureza_despesa IS NULL THEN _falta := array_append(_falta, 'natureza da despesa'::text); END IF;
    IF NEW.responsavel_pagamento IS NULL THEN _falta := array_append(_falta, 'responsável pelo pagamento'::text); END IF;
    IF btrim(COALESCE(NEW.base_contratual, '')) = '' THEN _falta := array_append(_falta, 'base contratual'::text); END IF;
    IF NEW.local_execucao IS NULL THEN _falta := array_append(_falta, 'local de execução'::text); END IF;
    IF NEW.local_execucao IN ('estrutura_cliente','campo') AND (btrim(COALESCE(NEW.autorizacao_por, '')) = '' OR NEW.autorizacao_em IS NULL
       OR NOT EXISTS (SELECT 1 FROM manut_os_documentos d WHERE d.os_id = NEW.id AND d.tipo = 'autorizacao_locador')) THEN
      _falta := array_append(_falta, 'autorização formal do locador'::text);
    END IF;
    SELECT COALESCE(sum(quantidade * valor_unitario), 0) INTO _total FROM manut_os_compra_itens WHERE os_id = NEW.id;
    _total := _total - COALESCE(NEW.oc_desconto, 0) + COALESCE(NEW.oc_frete, 0);
    IF NEW.limite_alcada > 0 AND _total > NEW.limite_alcada + 0.009 AND btrim(COALESCE(NEW.alcada_aprovado_por, '')) = '' THEN
      _falta := array_append(_falta, 'aprovação de alçada'::text);
    END IF;
    IF btrim(COALESCE(NEW.mecanico, '')) = '' THEN _falta := array_append(_falta, 'mecânico executor'::text); END IF;
    IF btrim(COALESCE(NEW.lider, '')) = '' THEN _falta := array_append(_falta, 'líder de oficina'::text); END IF;
    SELECT count(*) INTO _n FROM manut_os_itens WHERE os_id = NEW.id
      AND (resultado IS NULL OR (resultado <> 'nao_aplicavel' AND length(btrim(COALESCE(medicao, ''))) < 3));
    IF _n > 0 THEN _falta := array_append(_falta, ('resultado e medição em ' || _n || ' item(ns) do checklist')::text); END IF;
    FOR _o IN SELECT id, fornecedor, garantia_pecas_dias, garantia_servicos_dias FROM manut_os_orcamentos WHERE os_id = NEW.id AND escolhido LOOP
      IF _o.garantia_pecas_dias IS NULL AND _o.garantia_servicos_dias IS NULL THEN _falta := array_append(_falta, ('garantia de ' || _o.fornecedor)::text); END IF;
      SELECT * INTO _f FROM manut_os_fiscal WHERE orcamento_id = _o.id;
      IF NOT FOUND OR btrim(COALESCE(_f.nf_numero, '')) = '' OR _f.nf_emissao IS NULL OR _f.nf_valor IS NULL THEN
        _falta := array_append(_falta, ('nota fiscal de ' || _o.fornecedor)::text);
      END IF;
      IF NOT FOUND OR btrim(COALESCE(_f.pagamento_condicao, '')) = '' OR _f.pagamento_vencimento IS NULL THEN
        _falta := array_append(_falta, ('condição e vencimento do pagamento de ' || _o.fornecedor)::text);
      END IF;
    END LOOP;
    SELECT count(*) INTO _n FROM manut_os_compra_itens WHERE os_id = NEW.id AND tipo = 'peca'
      AND btrim(COALESCE(numero_serie, '')) = '' AND btrim(COALESCE(lote, '')) = '';
    IF _n > 0 THEN _falta := array_append(_falta, ('nº de série ou lote em ' || _n || ' peça(s)')::text); END IF;
    IF NEW.aceite_parecer IS NULL THEN _falta := array_append(_falta, 'parecer técnico de aceite'::text);
    ELSIF NEW.aceite_parecer = 'reprovado' THEN _falta := array_append(_falta, 'serviço reprovado no aceite'::text);
    ELSIF NEW.aceite_parecer = 'aprovado_ressalva' AND length(btrim(COALESCE(NEW.aceite_obs, ''))) < 10 THEN _falta := array_append(_falta, 'descrição da ressalva do aceite'::text);
    ELSIF NEW.aceite_parecer = 'aprovado' AND EXISTS (SELECT 1 FROM manut_os_itens WHERE os_id = NEW.id AND resultado = 'nao_conforme') THEN
      _falta := array_append(_falta, 'item não conforme — aceite só com ressalva'::text);
    END IF;
    IF array_length(_falta, 1) > 0 THEN
      RAISE EXCEPTION 'Para concluir a O.S. falta: %.', array_to_string(_falta, '; ');
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER manut_os_conformidade_conclusao BEFORE UPDATE ON public.manut_os
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_conformidade_conclusao();

-- Arquivos: comprovante de pagamento pode ser enviado depois da conclusão (pasta <os_id>/pagamento/)
CREATE POLICY manut_os_anexos_pagamento ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'manut-os-anexos'
  AND owner_id = (SELECT auth.uid())::text
  AND (storage.foldername(name))[2] = 'pagamento'
  AND (SELECT public.sgg_pode((SELECT auth.uid())))
  AND EXISTS (
    SELECT 1 FROM public.manut_os o JOIN public.manut_veiculos v ON v.id = o.veiculo_id
    WHERE o.id::text = (storage.foldername(objects.name))[1] AND o.status = 'concluida'
      AND ((SELECT public.ve_tudo((SELECT auth.uid()))) OR (v.filial_id IS NOT NULL AND v.filial_id IN (SELECT public.filiais_permitidas((SELECT auth.uid())))))
  )
);

DROP POLICY IF EXISTS manut_os_anexos_ler ON storage.objects;
CREATE POLICY manut_os_anexos_ler ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'manut-os-anexos'
  AND (SELECT public.sgg_pode((SELECT auth.uid())))
  AND EXISTS (
    SELECT 1 FROM public.manut_os o JOIN public.manut_veiculos v ON v.id = o.veiculo_id
    WHERE o.id::text = (storage.foldername(objects.name))[1]
      AND ((SELECT public.ve_tudo((SELECT auth.uid()))) OR (v.filial_id IS NOT NULL AND v.filial_id IN (SELECT public.filiais_efetivas((SELECT auth.uid())))))
  )
  AND (
    owner_id = (SELECT auth.uid())::text
    OR EXISTS (SELECT 1 FROM public.manut_os_orcamentos r WHERE r.arquivo_path = objects.name AND r.os_id::text = (storage.foldername(objects.name))[1])
    OR EXISTS (SELECT 1 FROM public.manut_os_fotos f WHERE f.arquivo_path = objects.name AND f.os_id::text = (storage.foldername(objects.name))[1])
    OR EXISTS (SELECT 1 FROM public.manut_os_documentos d WHERE d.arquivo_path = objects.name AND d.os_id::text = (storage.foldername(objects.name))[1])
    OR EXISTS (SELECT 1 FROM public.manut_os_fiscal x WHERE (x.nf_arquivo_path = objects.name OR x.comprovante_path = objects.name) AND x.os_id::text = (storage.foldername(objects.name))[1])
  )
);

CREATE OR REPLACE FUNCTION public.manut_os_aprovar_orcamentos(_os uuid, _selecao jsonb, _justificativa text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $fn$
DECLARE
  _num bigint; _qtd int; _menor numeric; _n int; _i int := 0; _total numeric := 0; _ids uuid[];
  _s jsonb; _o public.manut_os_orcamentos; _sel integer[]; _bruto numeric; _desc numeric; _frete numeric; _base numeric; _m int;
  _just text := NULLIF(btrim(COALESCE(_justificativa, '')), ''); _incompletos text;
BEGIN
  SELECT numero INTO _num FROM public.manut_os WHERE id = _os;
  IF NOT FOUND THEN RAISE EXCEPTION 'O.S. não encontrada.'; END IF;
  IF _selecao IS NULL OR jsonb_typeof(_selecao) <> 'array' THEN RAISE EXCEPTION 'Seleção inválida.'; END IF;
  _n := jsonb_array_length(_selecao);
  _ids := ARRAY(SELECT (e->>'orcamento_id')::uuid FROM jsonb_array_elements(_selecao) AS e);
  IF cardinality(_ids) <> (SELECT count(DISTINCT x) FROM unnest(_ids) AS x) THEN RAISE EXCEPTION 'O mesmo orçamento aparece duas vezes na seleção.'; END IF;
  SELECT count(*), min(valor_total) INTO _qtd, _menor FROM public.manut_os_orcamentos WHERE os_id = _os;
  IF _n > 0 AND _qtd < 3 THEN RAISE EXCEPTION 'Anexe pelo menos 3 orçamentos antes de escolher o fornecedor (há %).', _qtd; END IF;
  -- mapa de cotação completo: nenhum orçamento com nº, CNPJ, telefone ou data em branco
  IF _n > 0 THEN
    SELECT string_agg(r.fornecedor || ' (' || array_to_string(ARRAY_REMOVE(ARRAY[
        CASE WHEN btrim(COALESCE(r.numero, '')) = '' THEN 'nº do orçamento' END,
        CASE WHEN length(regexp_replace(COALESCE(r.cnpj, ''), '\D', '', 'g')) NOT IN (11, 14) THEN 'CNPJ' END,
        CASE WHEN length(regexp_replace(COALESCE(r.telefone, ''), '\D', '', 'g')) < 10 THEN 'telefone' END,
        CASE WHEN r.data_orcamento IS NULL THEN 'data' END], NULL), ', ') || ')', '; ')
      INTO _incompletos
    FROM public.manut_os_orcamentos r
    WHERE r.os_id = _os AND (btrim(COALESCE(r.numero, '')) = '' OR length(regexp_replace(COALESCE(r.cnpj, ''), '\D', '', 'g')) NOT IN (11, 14)
      OR length(regexp_replace(COALESCE(r.telefone, ''), '\D', '', 'g')) < 10 OR r.data_orcamento IS NULL);
    IF _incompletos IS NOT NULL THEN RAISE EXCEPTION 'Mapa de cotação incompleto — complete antes de aprovar: %.', _incompletos; END IF;
  END IF;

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
END $fn$;