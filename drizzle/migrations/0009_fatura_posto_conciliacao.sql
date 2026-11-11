CREATE TABLE public.frota_faturas_posto (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  posto_id uuid REFERENCES public.frota_postos(id) ON DELETE SET NULL,
  filial_id uuid REFERENCES public.filiais(id) ON DELETE SET NULL,
  emitente_nome text,
  emitente_cnpj text,
  nota_fiscal text,
  periodo_inicio date,
  periodo_fim date,
  arquivo_nome text NOT NULL,
  leitura text NOT NULL DEFAULT 'automatica' CHECK (leitura IN ('automatica', 'ia')),
  total_valor numeric,
  soma_linhas numeric,
  litros_combustivel numeric,
  qtd_linhas integer NOT NULL DEFAULT 0,
  qtd_confere integer NOT NULL DEFAULT 0,
  qtd_divergente integer NOT NULL DEFAULT 0,
  qtd_novos integer NOT NULL DEFAULT 0,
  qtd_ignorados integer NOT NULL DEFAULT 0,
  importado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.frota_faturas_posto TO authenticated;
GRANT ALL ON public.frota_faturas_posto TO service_role;
ALTER TABLE public.frota_faturas_posto ENABLE ROW LEVEL SECURITY;
CREATE POLICY frota_faturas_posto_ver ON public.frota_faturas_posto FOR SELECT TO authenticated
  USING ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT public.filiais_efetivas(auth.uid())))));
CREATE POLICY frota_faturas_posto_incluir ON public.frota_faturas_posto FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT public.filiais_efetivas(auth.uid())))));
CREATE INDEX frota_faturas_posto_criado ON public.frota_faturas_posto (created_at DESC);

CREATE TABLE public.frota_fatura_posto_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fatura_id uuid NOT NULL REFERENCES public.frota_faturas_posto(id) ON DELETE CASCADE,
  filial_id uuid REFERENCES public.filiais(id) ON DELETE SET NULL,
  linha integer NOT NULL,
  data date,
  placa text,
  veiculo_id uuid REFERENCES public.manut_veiculos(id) ON DELETE SET NULL,
  motorista text,
  cupom text,
  produto text,
  categoria text,
  litros numeric,
  preco_unitario numeric,
  valor numeric,
  km integer,
  situacao text NOT NULL CHECK (situacao IN ('confere', 'divergente', 'novo', 'sem_veiculo', 'incompleta', 'duplicada_fatura')),
  abastecimento_id uuid REFERENCES public.frota_abastecimentos(id) ON DELETE SET NULL,
  diferencas jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.frota_fatura_posto_itens TO authenticated;
GRANT ALL ON public.frota_fatura_posto_itens TO service_role;
ALTER TABLE public.frota_fatura_posto_itens ENABLE ROW LEVEL SECURITY;
CREATE POLICY frota_fatura_itens_ver ON public.frota_fatura_posto_itens FOR SELECT TO authenticated
  USING ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT public.filiais_efetivas(auth.uid())))));
CREATE POLICY frota_fatura_itens_incluir ON public.frota_fatura_posto_itens FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT public.filiais_efetivas(auth.uid())))));
CREATE INDEX frota_fatura_itens_fatura ON public.frota_fatura_posto_itens (fatura_id, linha);
CREATE INDEX frota_fatura_itens_abast ON public.frota_fatura_posto_itens (abastecimento_id);

ALTER TABLE public.frota_abastecimentos ADD COLUMN IF NOT EXISTS fatura_id uuid REFERENCES public.frota_faturas_posto(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS frota_abastecimentos_fatura ON public.frota_abastecimentos (fatura_id);

ALTER TABLE public.abastecimento_alertas DROP CONSTRAINT IF EXISTS abastecimento_alertas_fonte_check;
ALTER TABLE public.abastecimento_alertas ADD CONSTRAINT abastecimento_alertas_fonte_check CHECK (fonte = ANY (ARRAY['regra'::text, 'ia'::text, 'fatura'::text]));
ALTER TABLE public.abastecimento_alertas DROP CONSTRAINT IF EXISTS abastecimento_alertas_tipo_check;
ALTER TABLE public.abastecimento_alertas ADD CONSTRAINT abastecimento_alertas_tipo_check CHECK (tipo = ANY (ARRAY['duplicidade'::text, 'valor'::text, 'litros'::text, 'km'::text, 'preco'::text, 'data'::text]));

-- Importação atômica da fatura/extrato do posto: grava a conferência, lança só o que falta e abre alertas das divergências. Roda com as permissões (RLS) de quem importa.
CREATE OR REPLACE FUNCTION public.importar_fatura_posto(p_fatura jsonb, p_itens jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_ins integer := 0;
  v_al integer := 0;
  v_n integer;
  it jsonb;
  d jsonb;
  v_ab uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.sgg_pode(auth.uid()) THEN
    RAISE EXCEPTION 'Sem permissão para importar faturas de posto.';
  END IF;
  IF jsonb_typeof(p_itens) <> 'array' OR jsonb_array_length(p_itens) = 0 THEN
    RAISE EXCEPTION 'A fatura não tem linhas para importar.';
  END IF;
  IF jsonb_array_length(p_itens) > 1000 THEN
    RAISE EXCEPTION 'Máximo de 1000 linhas por fatura.';
  END IF;

  INSERT INTO public.frota_faturas_posto (posto_id, filial_id, emitente_nome, emitente_cnpj, nota_fiscal, periodo_inicio, periodo_fim, arquivo_nome, leitura,
    total_valor, soma_linhas, litros_combustivel, qtd_linhas, qtd_confere, qtd_divergente, qtd_novos, qtd_ignorados)
  VALUES (
    NULLIF(p_fatura->>'posto_id', '')::uuid, NULLIF(p_fatura->>'filial_id', '')::uuid, p_fatura->>'emitente_nome', p_fatura->>'emitente_cnpj', p_fatura->>'nota_fiscal',
    NULLIF(p_fatura->>'periodo_inicio', '')::date, NULLIF(p_fatura->>'periodo_fim', '')::date, coalesce(p_fatura->>'arquivo_nome', 'fatura'), coalesce(p_fatura->>'leitura', 'automatica'),
    NULLIF(p_fatura->>'total_valor', '')::numeric, NULLIF(p_fatura->>'soma_linhas', '')::numeric, NULLIF(p_fatura->>'litros_combustivel', '')::numeric,
    coalesce((p_fatura->>'qtd_linhas')::int, 0), coalesce((p_fatura->>'qtd_confere')::int, 0), coalesce((p_fatura->>'qtd_divergente')::int, 0),
    coalesce((p_fatura->>'qtd_novos')::int, 0), coalesce((p_fatura->>'qtd_ignorados')::int, 0))
  RETURNING id INTO v_id;

  FOR it IN SELECT value FROM jsonb_array_elements(p_itens) LOOP
    v_ab := NULLIF(it->>'abastecimento_id', '')::uuid;
    IF it->>'situacao' = 'novo' AND coalesce((it->>'lancar')::boolean, false) THEN
      v_ab := NULL;
      INSERT INTO public.frota_abastecimentos (veiculo_id, placa, data, litros, valor_total, km, combustivel, posto, posto_id, motorista,
        origem, origem_id, nf_numero, filial_id, fatura_id, lancado_por)
      VALUES (NULLIF(it->>'veiculo_id', '')::uuid, it->>'placa_frota', (it->>'data')::date, (it->>'litros')::numeric, coalesce(NULLIF(it->>'valor', '')::numeric, 0),
        NULLIF(it->>'km_lancar', '')::integer, it->>'categoria', p_fatura->>'posto_nome', NULLIF(p_fatura->>'posto_id', '')::uuid, it->>'motorista',
        'fatura_posto', it->>'origem_id', it->>'cupom', NULLIF(it->>'filial_id', '')::uuid, v_id, auth.uid())
      ON CONFLICT (origem, origem_id) DO NOTHING
      RETURNING id INTO v_ab;
      IF v_ab IS NULL THEN
        SELECT id INTO v_ab FROM public.frota_abastecimentos WHERE origem = 'fatura_posto' AND origem_id = it->>'origem_id';
      ELSE
        v_ins := v_ins + 1;
      END IF;
    END IF;

    INSERT INTO public.frota_fatura_posto_itens (fatura_id, filial_id, linha, data, placa, veiculo_id, motorista, cupom, produto, categoria, litros, preco_unitario, valor, km, situacao, abastecimento_id, diferencas)
    VALUES (v_id, coalesce(NULLIF(it->>'filial_id', '')::uuid, NULLIF(p_fatura->>'filial_id', '')::uuid), coalesce((it->>'linha')::int, 0), NULLIF(it->>'data', '')::date, it->>'placa',
      NULLIF(it->>'veiculo_id', '')::uuid, it->>'motorista', it->>'cupom', it->>'produto', it->>'categoria', NULLIF(it->>'litros', '')::numeric,
      NULLIF(it->>'preco_unitario', '')::numeric, NULLIF(it->>'valor', '')::numeric, NULLIF(it->>'km', '')::integer, it->>'situacao', v_ab, coalesce(it->'diferencas', '[]'::jsonb));

    IF it->>'situacao' = 'divergente' AND v_ab IS NOT NULL AND coalesce((p_fatura->>'criar_alertas')::boolean, true) THEN
      FOR d IN SELECT value FROM jsonb_array_elements(coalesce(it->'diferencas', '[]'::jsonb)) LOOP
        INSERT INTO public.abastecimento_alertas (abastecimento_id, tipo, severidade, fonte, motivo)
        VALUES (v_ab, d->>'tipo', coalesce(d->>'severidade', 'media'), 'fatura', left(d->>'motivo', 1000))
        ON CONFLICT (abastecimento_id, tipo, fonte) DO NOTHING;
        GET DIAGNOSTICS v_n = ROW_COUNT;
        v_al := v_al + v_n;
      END LOOP;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('fatura_id', v_id, 'inseridos', v_ins, 'alertas', v_al);
END;
$$;
REVOKE ALL ON FUNCTION public.importar_fatura_posto(jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.importar_fatura_posto(jsonb, jsonb) TO authenticated, service_role;