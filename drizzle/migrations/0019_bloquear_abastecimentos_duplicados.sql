-- Um abastecimento só existe uma vez: mesma placa, dia, km, litros e valor = mesmo lançamento, venha de onde vier.
CREATE UNIQUE INDEX IF NOT EXISTS frota_abastecimentos_unico
  ON public.frota_abastecimentos (public.placa_norm(placa), data, coalesce(km, -1), round(litros, 2), round(valor_total, 2));

-- A mesma fatura/extrato do posto só pode ser importada uma vez.
CREATE UNIQUE INDEX IF NOT EXISTS frota_faturas_posto_unica
  ON public.frota_faturas_posto (coalesce(emitente_cnpj, upper(emitente_nome)), periodo_inicio, periodo_fim, round(total_valor, 2));

CREATE OR REPLACE FUNCTION public.importar_fatura_posto(p_fatura jsonb, p_itens jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid;
  v_ins integer := 0;
  v_al integer := 0;
  v_n integer;
  it jsonb;
  d jsonb;
  v_ab uuid;
  v_ja timestamptz;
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

  SELECT f.created_at INTO v_ja FROM public.frota_faturas_posto f
   WHERE coalesce(f.emitente_cnpj, upper(f.emitente_nome)) = coalesce(p_fatura->>'emitente_cnpj', upper(p_fatura->>'emitente_nome'))
     AND f.periodo_inicio = NULLIF(p_fatura->>'periodo_inicio', '')::date AND f.periodo_fim = NULLIF(p_fatura->>'periodo_fim', '')::date
     AND round(f.total_valor, 2) = round(NULLIF(p_fatura->>'total_valor', '')::numeric, 2)
   LIMIT 1;
  IF v_ja IS NOT NULL THEN
    RAISE EXCEPTION 'Esta fatura já foi importada em % (mesmo posto, período e total). Não é permitido importar em duplicidade.', to_char(v_ja AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI')
      USING ERRCODE = '23505';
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
      ON CONFLICT DO NOTHING
      RETURNING id INTO v_ab;
      IF v_ab IS NULL THEN
        -- Já existia (mesma linha da fatura ou o mesmo abastecimento lançado por outra fonte): reaproveita, nunca duplica.
        SELECT a.id INTO v_ab FROM public.frota_abastecimentos a
         WHERE (a.origem = 'fatura_posto' AND a.origem_id = it->>'origem_id')
            OR (public.placa_norm(a.placa) = public.placa_norm(it->>'placa_frota') AND a.data = (it->>'data')::date
                AND coalesce(a.km, -1) = coalesce(NULLIF(it->>'km_lancar', '')::integer, -1)
                AND round(a.litros, 2) = round((it->>'litros')::numeric, 2)
                AND round(a.valor_total, 2) = round(coalesce(NULLIF(it->>'valor', '')::numeric, 0), 2))
         LIMIT 1;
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
$function$;

CREATE OR REPLACE FUNCTION public.motorista_lancar_abastecimento(_placa text, _data date, _litros numeric, _valor numeric, _km integer, _combustivel text, _posto text, _fotos text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _u uuid := auth.uid();
  v record;
  _hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  _nome text;
  _id uuid;
  f text;
BEGIN
  IF _u IS NULL THEN RAISE EXCEPTION 'Entre com seu usuário para lançar o abastecimento.'; END IF;
  IF NOT (public.sgg_pode(_u) OR public.e_motorista(_u)) THEN RAISE EXCEPTION 'Seu usuário não está liberado para lançar abastecimento.'; END IF;
  SELECT mv.id, mv.placa, mv.filial_id, mv.km_atual INTO v FROM public.manut_veiculos mv
   WHERE public.placa_norm(mv.placa) = public.placa_norm(_placa) AND mv.ativo AND public.veiculo_qr_ok(_u, mv.filial_id) LIMIT 1;
  IF v.id IS NULL THEN RAISE EXCEPTION 'Veículo não encontrado ou não liberado para você.'; END IF;
  IF _fotos IS NULL OR coalesce(array_length(_fotos, 1), 0) <> 3 THEN RAISE EXCEPTION 'Envie as 3 fotos: bomba, hodômetro e cupom.'; END IF;
  FOREACH f IN ARRAY _fotos LOOP
    IF f IS NULL OR f = '' OR f NOT LIKE _u::text || '/%' THEN RAISE EXCEPTION 'Envie as 3 fotos: bomba, hodômetro e cupom.'; END IF;
  END LOOP;
  IF _litros IS NULL OR _litros <= 0 OR _litros > 2000 THEN RAISE EXCEPTION 'Informe os litros abastecidos.'; END IF;
  IF _valor IS NULL OR _valor <= 0 THEN RAISE EXCEPTION 'Informe o valor total pago.'; END IF;
  IF _km IS NULL OR _km <= 0 THEN RAISE EXCEPTION 'Informe o km do hodômetro.'; END IF;
  IF _km < coalesce(v.km_atual, 0) THEN
    RAISE EXCEPTION 'O km informado (%) é menor que o último registrado para o veículo (%). Confira o hodômetro.', _km, v.km_atual;
  END IF;
  IF _data IS NULL OR _data > _hoje OR _data < _hoje - 3 THEN RAISE EXCEPTION 'A data deve ser de hoje ou dos últimos 3 dias.'; END IF;
  -- Duplicidade com qualquer fonte (motorista, planilha, fatura, manual): mesmo veículo, dia e litros.
  IF EXISTS (SELECT 1 FROM public.frota_abastecimentos a
              WHERE (a.veiculo_id = v.id OR public.placa_norm(a.placa) = public.placa_norm(v.placa))
                AND a.data = _data AND round(a.litros, 2) = round(_litros, 2)) THEN
    RAISE EXCEPTION 'Este abastecimento já foi lançado (mesmo veículo, dia e litros). Não é permitido lançar em duplicidade.';
  END IF;
  SELECT coalesce(nullif(p.full_name, ''), p.email) INTO _nome FROM public.profiles p WHERE p.id = _u;
  INSERT INTO public.frota_abastecimentos (origem, origem_id, veiculo_id, filial_id, placa, data, litros, valor_total, km, combustivel, posto, motorista, lancado_por, foto_bomba, foto_hodometro, foto_cupom)
  VALUES ('motorista_qr', gen_random_uuid()::text, v.id, v.filial_id, v.placa, _data, round(_litros, 2), round(_valor, 2), _km, upper(nullif(trim(_combustivel), '')), nullif(trim(_posto), ''), _nome, _u, _fotos[1], _fotos[2], _fotos[3])
  RETURNING id INTO _id;
  UPDATE public.manut_veiculos SET km_atual = _km, km_atualizado_em = _hoje WHERE id = v.id AND km_atual < _km;
  RETURN _id;
END $function$;
REVOKE EXECUTE ON FUNCTION public.motorista_lancar_abastecimento(text, date, numeric, numeric, integer, text, text, text[]) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.motorista_lancar_abastecimento(text, date, numeric, numeric, integer, text, text, text[]) TO authenticated;