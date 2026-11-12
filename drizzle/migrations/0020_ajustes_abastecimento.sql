CREATE TABLE public.frota_abastecimento_ajustes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  abastecimento_id uuid REFERENCES public.frota_abastecimentos(id) ON DELETE SET NULL,
  origem text, origem_id text, filial_id uuid, placa text, data date,
  litros_orig numeric, valor_orig numeric, combustivel_orig text,
  litros_novo numeric, valor_novo numeric, combustivel_novo text,
  excluido boolean NOT NULL DEFAULT false,
  dados_originais jsonb,
  regra text NOT NULL, motivo text NOT NULL, confianca text,
  automatica boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'aplicada' CHECK (status IN ('aplicada','desfeita','mantido','superada','substituida')),
  criado_por uuid, criado_em timestamptz NOT NULL DEFAULT now(),
  decidido_por uuid, decidido_em timestamptz
);
GRANT SELECT ON public.frota_abastecimento_ajustes TO authenticated;
GRANT ALL ON public.frota_abastecimento_ajustes TO service_role;
ALTER TABLE public.frota_abastecimento_ajustes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "frota_abastecimento_ajustes_ver" ON public.frota_abastecimento_ajustes FOR SELECT TO authenticated
  USING ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT public.filiais_efetivas(auth.uid())))));
CREATE UNIQUE INDEX frota_abast_ajuste_ativo ON public.frota_abastecimento_ajustes (abastecimento_id) WHERE status IN ('aplicada','mantido') AND abastecimento_id IS NOT NULL;
CREATE INDEX frota_abast_ajuste_origem ON public.frota_abastecimento_ajustes (origem, origem_id) WHERE status = 'aplicada';

-- Núcleo: aplica um ajuste (litros/valor/produto ou exclusão de duplicado) guardando os valores originais. Só service role chama direto.
CREATE OR REPLACE FUNCTION public.abastecimento_aplicar_ajuste_interno(_id uuid, _litros numeric, _valor numeric, _combustivel text, _excluir boolean,
  _regra text, _motivo text, _confianca text, _automatica boolean, _usuario uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.frota_abastecimentos%ROWTYPE; p public.frota_abastecimento_ajustes%ROWTYPE;
  lo numeric; vo numeric; co text; nl numeric; nv numeric; nc text; nid uuid;
BEGIN
  SELECT * INTO a FROM public.frota_abastecimentos WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lançamento não encontrado.'; END IF;
  IF coalesce(trim(_motivo), '') = '' THEN RAISE EXCEPTION 'Informe o motivo da correção.'; END IF;
  IF _automatica AND EXISTS (SELECT 1 FROM public.frota_abastecimento_ajustes WHERE abastecimento_id = _id AND status IN ('desfeita','mantido')) THEN
    RETURN NULL; -- correção desfeita ou lançamento conferido: o robô não repete
  END IF;
  SELECT * INTO p FROM public.frota_abastecimento_ajustes WHERE abastecimento_id = _id AND status IN ('aplicada','mantido') LIMIT 1;
  IF FOUND AND p.status = 'aplicada' THEN lo := p.litros_orig; vo := p.valor_orig; co := p.combustivel_orig;
  ELSE lo := a.litros; vo := a.valor_total; co := a.combustivel; END IF;
  IF FOUND THEN UPDATE public.frota_abastecimento_ajustes SET status = 'substituida', decidido_por = _usuario, decidido_em = now() WHERE id = p.id; END IF;
  nl := coalesce(_litros, a.litros); nv := coalesce(_valor, a.valor_total); nc := coalesce(nullif(upper(trim(_combustivel)), ''), a.combustivel);
  IF NOT coalesce(_excluir, false) AND (nl IS NULL OR nl <= 0) THEN RAISE EXCEPTION 'Litros precisam ser maiores que zero.'; END IF;
  IF NOT coalesce(_excluir, false) AND (nv IS NULL OR nv < 0) THEN RAISE EXCEPTION 'Valor não pode ser negativo.'; END IF;
  INSERT INTO public.frota_abastecimento_ajustes (abastecimento_id, origem, origem_id, filial_id, placa, data, litros_orig, valor_orig, combustivel_orig,
    litros_novo, valor_novo, combustivel_novo, excluido, dados_originais, regra, motivo, confianca, automatica, criado_por)
  VALUES (_id, a.origem, a.origem_id, a.filial_id, a.placa, a.data, lo, vo, co,
    CASE WHEN _excluir THEN NULL ELSE nl END, CASE WHEN _excluir THEN NULL ELSE nv END, CASE WHEN _excluir THEN NULL ELSE nc END,
    coalesce(_excluir, false), to_jsonb(a), _regra, trim(_motivo), _confianca, coalesce(_automatica, false), _usuario)
  RETURNING id INTO nid;
  BEGIN
    IF coalesce(_excluir, false) THEN DELETE FROM public.frota_abastecimentos WHERE id = _id;
    ELSE UPDATE public.frota_abastecimentos SET litros = nl, valor_total = nv, combustivel = nc WHERE id = _id; END IF;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'Com esses valores o lançamento ficaria igual a outro já existente (mesma placa, dia, km, litros e valor). Se é repetido, use "Excluir duplicado".';
  END;
  RETURN nid;
END $$;
REVOKE ALL ON FUNCTION public.abastecimento_aplicar_ajuste_interno(uuid, numeric, numeric, text, boolean, text, text, text, boolean, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.abastecimento_aplicar_ajuste_interno(uuid, numeric, numeric, text, boolean, text, text, text, boolean, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.abastecimento_pode_ajustar(_u uuid, _filial uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _u IS NOT NULL AND public.sgg_pode(_u) AND (public.ve_tudo(_u) OR (_filial IS NOT NULL AND _filial IN (SELECT public.filiais_permitidas(_u))));
$$;
REVOKE ALL ON FUNCTION public.abastecimento_pode_ajustar(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.abastecimento_pode_ajustar(uuid, uuid) TO authenticated, service_role;

-- Correção manual (analista): mesmas regras, registra quem corrigiu.
CREATE OR REPLACE FUNCTION public.abastecimento_ajustar(_id uuid, _litros numeric, _valor numeric, _combustivel text, _excluir boolean, _regra text, _motivo text, _confianca text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f uuid;
BEGIN
  SELECT filial_id INTO f FROM public.frota_abastecimentos WHERE id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lançamento não encontrado.'; END IF;
  IF NOT public.abastecimento_pode_ajustar(auth.uid(), f) THEN RAISE EXCEPTION 'Sem permissão para corrigir este lançamento.'; END IF;
  RETURN public.abastecimento_aplicar_ajuste_interno(_id, _litros, _valor, _combustivel, _excluir, coalesce(nullif(_regra, ''), 'manual'), _motivo, _confianca, false, auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.abastecimento_ajustar(uuid, numeric, numeric, text, boolean, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.abastecimento_ajustar(uuid, numeric, numeric, text, boolean, text, text, text) TO authenticated;

-- "Está certo assim": conferido, não aparece mais na revisão e o robô não mexe.
CREATE OR REPLACE FUNCTION public.abastecimento_manter(_id uuid, _motivo text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.frota_abastecimentos%ROWTYPE; nid uuid;
BEGIN
  SELECT * INTO a FROM public.frota_abastecimentos WHERE id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lançamento não encontrado.'; END IF;
  IF NOT public.abastecimento_pode_ajustar(auth.uid(), a.filial_id) THEN RAISE EXCEPTION 'Sem permissão para conferir este lançamento.'; END IF;
  IF EXISTS (SELECT 1 FROM public.frota_abastecimento_ajustes WHERE abastecimento_id = _id AND status = 'aplicada') THEN
    RAISE EXCEPTION 'Este lançamento já tem uma correção aplicada. Desfaça a correção antes.';
  END IF;
  UPDATE public.frota_abastecimento_ajustes SET status = 'substituida', decidido_por = auth.uid(), decidido_em = now() WHERE abastecimento_id = _id AND status = 'mantido';
  INSERT INTO public.frota_abastecimento_ajustes (abastecimento_id, origem, origem_id, filial_id, placa, data, litros_orig, valor_orig, combustivel_orig,
    litros_novo, valor_novo, combustivel_novo, regra, motivo, status, criado_por)
  VALUES (_id, a.origem, a.origem_id, a.filial_id, a.placa, a.data, a.litros, a.valor_total, a.combustivel, a.litros, a.valor_total, a.combustivel,
    'conferido', coalesce(nullif(trim(_motivo), ''), 'Conferido: valores corretos'), 'mantido', auth.uid())
  RETURNING id INTO nid;
  RETURN nid;
END $$;
REVOKE ALL ON FUNCTION public.abastecimento_manter(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.abastecimento_manter(uuid, text) TO authenticated;

-- Desfazer: volta os valores originais (ou recria o lançamento excluído); o robô não repete a correção.
CREATE OR REPLACE FUNCTION public.abastecimento_desfazer_ajuste(_ajuste uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE j public.frota_abastecimento_ajustes%ROWTYPE; r public.frota_abastecimentos%ROWTYPE;
BEGIN
  SELECT * INTO j FROM public.frota_abastecimento_ajustes WHERE id = _ajuste FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Correção não encontrada.'; END IF;
  IF NOT public.abastecimento_pode_ajustar(auth.uid(), j.filial_id) THEN RAISE EXCEPTION 'Sem permissão para desfazer esta correção.'; END IF;
  IF j.status NOT IN ('aplicada','mantido') THEN RAISE EXCEPTION 'Esta correção já não está ativa.'; END IF;
  IF j.status = 'aplicada' THEN
    BEGIN
      IF j.excluido THEN
        r := jsonb_populate_record(NULL::public.frota_abastecimentos, j.dados_originais);
        INSERT INTO public.frota_abastecimentos SELECT r.*;
        UPDATE public.frota_abastecimento_ajustes SET abastecimento_id = r.id WHERE id = j.id;
      ELSIF j.abastecimento_id IS NOT NULL THEN
        UPDATE public.frota_abastecimentos SET litros = j.litros_orig, valor_total = j.valor_orig, combustivel = j.combustivel_orig WHERE id = j.abastecimento_id;
      END IF;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'Não dá para desfazer: os valores originais ficariam iguais a outro lançamento já existente.';
    END;
  END IF;
  UPDATE public.frota_abastecimento_ajustes SET status = 'desfeita', decidido_por = auth.uid(), decidido_em = now() WHERE id = j.id;
END $$;
REVOKE ALL ON FUNCTION public.abastecimento_desfazer_ajuste(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.abastecimento_desfazer_ajuste(uuid) TO authenticated;