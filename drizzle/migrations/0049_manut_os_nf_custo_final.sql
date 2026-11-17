-- NF da O.S.: lançamento automático, nota complementar (produto + serviço separados), custo final validado e aprendizado por fornecedor.
ALTER TABLE public.manut_os_fiscal
  ADD COLUMN IF NOT EXISTS nf_tipo text CHECK (nf_tipo IS NULL OR nf_tipo IN ('produto','servico')),
  ADD COLUMN IF NOT EXISTS nf_lida_ia boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS nf2_tipo text CHECK (nf2_tipo IS NULL OR nf2_tipo IN ('produto','servico')),
  ADD COLUMN IF NOT EXISTS nf2_numero text,
  ADD COLUMN IF NOT EXISTS nf2_serie text,
  ADD COLUMN IF NOT EXISTS nf2_chave text,
  ADD COLUMN IF NOT EXISTS nf2_emissao date,
  ADD COLUMN IF NOT EXISTS nf2_valor numeric(14,2) CHECK (nf2_valor IS NULL OR nf2_valor >= 0),
  ADD COLUMN IF NOT EXISTS nf2_arquivo_path text,
  ADD COLUMN IF NOT EXISTS nf2_arquivo_nome text,
  ADD COLUMN IF NOT EXISTS custo_justificativa text;

ALTER TABLE public.manut_os
  ADD COLUMN IF NOT EXISTS custo_final numeric(14,2),
  ADD COLUMN IF NOT EXISTS custo_final_oc numeric(14,2),
  ADD COLUMN IF NOT EXISTS custo_final_validado_em timestamptz;

-- Perfil aprendido do fornecedor a cada nota lida.
ALTER TABLE public.manut_os_cadastros
  ADD COLUMN IF NOT EXISTS cnpj text,
  ADD COLUMN IF NOT EXISTS nf_padrao text CHECK (nf_padrao IS NULL OR nf_padrao IN ('produto','servico','unica_produto','unica_servico','separada')),
  ADD COLUMN IF NOT EXISTS pagamento_condicao text,
  ADD COLUMN IF NOT EXISTS garantia_pecas_dias integer CHECK (garantia_pecas_dias IS NULL OR garantia_pecas_dias >= 0),
  ADD COLUMN IF NOT EXISTS garantia_servicos_dias integer CHECK (garantia_servicos_dias IS NULL OR garantia_servicos_dias >= 0),
  ADD COLUMN IF NOT EXISTS garantia_km integer CHECK (garantia_km IS NULL OR garantia_km >= 0),
  ADD COLUMN IF NOT EXISTS nf_lidas integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS nf_conferidas integer NOT NULL DEFAULT 0;

-- Aprende com a nota: CNPJ (o primeiro confirmado fica), forma de emissão, condição e garantia mais recentes, contadores.
-- Nunca reativa um fornecedor excluído.
CREATE OR REPLACE FUNCTION public.manut_os_fornecedor_aprender_nf(_nome text, _dados jsonb)
RETURNS void LANGUAGE plpgsql SET search_path = public AS $fn$
DECLARE _n text := btrim(regexp_replace(COALESCE(_nome, ''), '\s+', ' ', 'g'));
  _cnpj text := regexp_replace(COALESCE(_dados->>'cnpj', ''), '\D', '', 'g');
  _padrao text := NULLIF(_dados->>'nf_padrao', '');
BEGIN
  IF length(_n) < 2 THEN RETURN; END IF;
  IF length(_cnpj) <> 14 THEN _cnpj := NULL; END IF;
  IF _padrao IS NOT NULL AND _padrao NOT IN ('produto','servico','unica_produto','unica_servico','separada') THEN _padrao := NULL; END IF;
  INSERT INTO public.manut_os_cadastros (tipo, nome, usos, ultimo_uso) VALUES ('fornecedor', _n, 1, now())
    ON CONFLICT (tipo, nome_chave) DO NOTHING;
  UPDATE public.manut_os_cadastros SET
    cnpj = COALESCE(cnpj, _cnpj),
    nf_padrao = COALESCE(_padrao, nf_padrao),
    pagamento_condicao = COALESCE(NULLIF(btrim(COALESCE(_dados->>'pagamento_condicao', '')), ''), pagamento_condicao),
    garantia_pecas_dias = COALESCE(CASE WHEN (_dados->>'garantia_pecas_dias') ~ '^\d{1,5}$' THEN (_dados->>'garantia_pecas_dias')::int END, garantia_pecas_dias),
    garantia_servicos_dias = COALESCE(CASE WHEN (_dados->>'garantia_servicos_dias') ~ '^\d{1,5}$' THEN (_dados->>'garantia_servicos_dias')::int END, garantia_servicos_dias),
    garantia_km = COALESCE(CASE WHEN (_dados->>'garantia_km') ~ '^\d{1,7}$' THEN (_dados->>'garantia_km')::int END, garantia_km),
    nf_lidas = nf_lidas + CASE WHEN COALESCE((_dados->>'lida')::boolean, false) THEN 1 ELSE 0 END,
    nf_conferidas = nf_conferidas + CASE WHEN COALESCE((_dados->>'conferida')::boolean, false) THEN 1 ELSE 0 END,
    ultimo_uso = now()
  WHERE tipo = 'fornecedor' AND nome_chave = lower(_n);
END $fn$;
REVOKE ALL ON FUNCTION public.manut_os_fornecedor_aprender_nf(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manut_os_fornecedor_aprender_nf(text, jsonb) TO authenticated;

-- A nota complementar e a justificativa de custo travam com a O.S., como a NF principal.
CREATE OR REPLACE FUNCTION public.tg_manut_os_fiscal_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $fn$
DECLARE _st text;
BEGIN
  SELECT status INTO _st FROM public.manut_os WHERE id = COALESCE(NEW.os_id, OLD.os_id);
  IF _st = 'cancelada' THEN RAISE EXCEPTION 'A O.S. está cancelada — nota fiscal e pagamento não podem ser alterados.'; END IF;
  IF TG_OP = 'UPDATE' AND NEW.os_id IS DISTINCT FROM OLD.os_id THEN RAISE EXCEPTION 'O registro fiscal não pode mudar de O.S.'; END IF;
  IF _st = 'concluida' THEN
    IF TG_OP <> 'UPDATE' THEN RAISE EXCEPTION 'A O.S. já está concluída — a nota fiscal não pode mais ser incluída ou excluída.'; END IF;
    IF (NEW.fornecedor, NEW.cnpj, NEW.oc_numero, NEW.nf_numero, NEW.nf_serie, NEW.nf_chave, NEW.nf_emissao, NEW.nf_valor, NEW.nf_arquivo_path, NEW.nf_arquivo_nome, NEW.pagamento_condicao, NEW.pagamento_vencimento, NEW.orcamento_id,
        NEW.nf_tipo, NEW.nf2_tipo, NEW.nf2_numero, NEW.nf2_serie, NEW.nf2_chave, NEW.nf2_emissao, NEW.nf2_valor, NEW.nf2_arquivo_path, NEW.nf2_arquivo_nome, NEW.custo_justificativa)
       IS DISTINCT FROM (OLD.fornecedor, OLD.cnpj, OLD.oc_numero, OLD.nf_numero, OLD.nf_serie, OLD.nf_chave, OLD.nf_emissao, OLD.nf_valor, OLD.nf_arquivo_path, OLD.nf_arquivo_nome, OLD.pagamento_condicao, OLD.pagamento_vencimento, OLD.orcamento_id,
        OLD.nf_tipo, OLD.nf2_tipo, OLD.nf2_numero, OLD.nf2_serie, OLD.nf2_chave, OLD.nf2_emissao, OLD.nf2_valor, OLD.nf2_arquivo_path, OLD.nf2_arquivo_nome, OLD.custo_justificativa) THEN
      RAISE EXCEPTION 'A O.S. já está concluída — só a baixa do pagamento (data, forma, valor e comprovante) pode ser registrada.';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' THEN NEW.updated_at := now(); END IF;
  RETURN COALESCE(NEW, OLD);
END $fn$;

CREATE OR REPLACE FUNCTION public.tg_manut_os_conformidade_conclusao()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $fn$
DECLARE _falta text[] := '{}'; _n int; _total numeric; _o record; _f public.manut_os_fiscal;
  _tem boolean; _oc numeric; _ni int; _nf numeric; _soma_oc numeric := 0; _soma_nf numeric := 0; _forn int := 0;
BEGIN
  IF OLD.status IN ('concluida','cancelada') AND (
       NEW.natureza_despesa IS DISTINCT FROM OLD.natureza_despesa OR NEW.responsavel_pagamento IS DISTINCT FROM OLD.responsavel_pagamento
    OR NEW.base_contratual IS DISTINCT FROM OLD.base_contratual OR NEW.limite_alcada IS DISTINCT FROM OLD.limite_alcada
    OR NEW.alcada_aprovado_por IS DISTINCT FROM OLD.alcada_aprovado_por OR NEW.local_execucao IS DISTINCT FROM OLD.local_execucao
    OR NEW.autorizacao_por IS DISTINCT FROM OLD.autorizacao_por OR NEW.autorizacao_em IS DISTINCT FROM OLD.autorizacao_em
    OR NEW.aceite_parecer IS DISTINCT FROM OLD.aceite_parecer OR NEW.aceite_obs IS DISTINCT FROM OLD.aceite_obs
    OR NEW.centro_custo IS DISTINCT FROM OLD.centro_custo OR NEW.responsavel_locacao IS DISTINCT FROM OLD.responsavel_locacao
    OR NEW.locacao_contrato IS DISTINCT FROM OLD.locacao_contrato
    OR NEW.custo_final IS DISTINCT FROM OLD.custo_final OR NEW.custo_final_oc IS DISTINCT FROM OLD.custo_final_oc
    OR NEW.custo_final_validado_em IS DISTINCT FROM OLD.custo_final_validado_em) THEN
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
    FOR _o IN SELECT id, fornecedor, garantia_pecas_dias, garantia_servicos_dias, valor_total, oc_desconto, oc_frete FROM manut_os_orcamentos WHERE os_id = NEW.id AND escolhido LOOP
      IF _o.garantia_pecas_dias IS NULL AND _o.garantia_servicos_dias IS NULL THEN _falta := array_append(_falta, ('garantia de ' || _o.fornecedor)::text); END IF;
      -- Valor da OC deste fornecedor (itens aprovados - desconto + frete); sem itens = valor do orçamento.
      SELECT round(COALESCE(sum(quantidade * valor_unitario), 0), 2), count(*) INTO _oc, _ni FROM manut_os_compra_itens WHERE orcamento_id = _o.id;
      IF _ni = 0 THEN _oc := COALESCE(_o.valor_total, 0);
      ELSE _oc := _oc - GREATEST(0, round(COALESCE(_o.oc_desconto, 0), 2)) + GREATEST(0, round(COALESCE(_o.oc_frete, 0), 2)); END IF;
      SELECT * INTO _f FROM manut_os_fiscal WHERE orcamento_id = _o.id;
      _tem := FOUND;
      IF NOT _tem OR btrim(COALESCE(_f.nf_numero, '')) = '' OR _f.nf_emissao IS NULL OR _f.nf_valor IS NULL THEN
        _falta := array_append(_falta, ('nota fiscal de ' || _o.fornecedor)::text);
      END IF;
      IF NOT _tem OR btrim(COALESCE(_f.pagamento_condicao, '')) = '' OR _f.pagamento_vencimento IS NULL THEN
        _falta := array_append(_falta, ('condição e vencimento do pagamento de ' || _o.fornecedor)::text);
      END IF;
      -- Custo final: soma das notas do fornecedor = valor da OC (ou diferença justificada).
      IF _tem AND _f.nf_valor IS NOT NULL THEN
        _nf := round(_f.nf_valor + COALESCE(_f.nf2_valor, 0), 2);
        IF abs(_nf - _oc) > 0.011 AND length(btrim(COALESCE(_f.custo_justificativa, ''))) < 10 THEN
          _falta := array_append(_falta, ('custo final de ' || _o.fornecedor || ' (NF R$ ' || to_char(_nf, 'FM999G999G990D00') || ' × OC R$ ' || to_char(_oc, 'FM999G999G990D00') || ' — justifique a diferença)')::text);
        END IF;
        _soma_nf := _soma_nf + _nf;
      END IF;
      _soma_oc := _soma_oc + _oc; _forn := _forn + 1;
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
    -- Custo final validado: fica gravado na O.S. concluída.
    IF _forn > 0 THEN
      NEW.custo_final := round(_soma_nf, 2); NEW.custo_final_oc := round(_soma_oc, 2); NEW.custo_final_validado_em := now();
    END IF;
  END IF;
  RETURN NEW;
END $fn$;
