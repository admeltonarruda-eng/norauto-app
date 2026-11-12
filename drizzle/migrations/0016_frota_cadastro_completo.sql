ALTER TABLE public.manut_veiculos
  ADD COLUMN IF NOT EXISTS montadora text,
  ADD COLUMN IF NOT EXISTS ano_modelo text,
  ADD COLUMN IF NOT EXISTS chassi text,
  ADD COLUMN IF NOT EXISTS renavam text,
  ADD COLUMN IF NOT EXISTS cor text,
  ADD COLUMN IF NOT EXISTS proprietario text,
  ADD COLUMN IF NOT EXISTS seguradora text,
  ADD COLUMN IF NOT EXISTS locacao_cliente_nome text,
  ADD COLUMN IF NOT EXISTS locacao_tipo_contrato text,
  ADD COLUMN IF NOT EXISTS locacao_termino date;

-- Backfill a partir da procedência gravada em observacoes (importações anteriores).
UPDATE public.manut_veiculos SET
  montadora = coalesce(montadora, nullif(trim(substring(observacoes from 'Montadora: ([^;]*)')), '')),
  chassi = coalesce(chassi, nullif(upper(regexp_replace(substring(observacoes from 'Chassi: ([^;]*)'), '[^A-Za-z0-9]', '', 'g')), '')),
  renavam = coalesce(renavam, CASE
    WHEN regexp_replace(regexp_replace(coalesce(substring(observacoes from 'Renavam: ([^;]*)'), ''), '\.0+\s*$', ''), '\D', '', 'g') ~ '^\d{9,11}$'
    THEN lpad(regexp_replace(regexp_replace(substring(observacoes from 'Renavam: ([^;]*)'), '\.0+\s*$', ''), '\D', '', 'g'), 11, '0') END),
  ano_modelo = coalesce(ano_modelo, nullif(substring(substring(observacoes from 'Ano Modelo: ([^;]*)') from '\d{4}'), '')),
  cor = coalesce(cor, nullif(trim(substring(observacoes from 'Cor: ([^;]*)')), '')),
  proprietario = coalesce(proprietario, nullif(trim(substring(observacoes from 'Proprietário: ([^;]*)')), '')),
  seguradora = coalesce(seguradora, nullif(trim(substring(observacoes from 'Seguradora: ([^;]*)')), '')),
  locacao_cliente_nome = coalesce(locacao_cliente_nome, nullif(trim(substring(observacoes from 'Cliente: ([^;]*)')), ''))
WHERE observacoes IS NOT NULL;

CREATE INDEX IF NOT EXISTS manut_veiculos_chassi_idx ON public.manut_veiculos (chassi);

CREATE OR REPLACE FUNCTION public.importar_relatorio_locacao(p_import jsonb, p_itens jsonb, p_aliases jsonb, p_liberar jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  it jsonb; n integer; km_novo integer;
  v_atual int := 0; v_novos int := 0; v_vinc int := 0; v_trocas int := 0; v_km int := 0; v_lib int := 0;
  nao_gravados text[] := '{}';
  v_id uuid; v_contrato uuid; v_antes uuid; v_km_antes integer;
BEGIN
  IF NOT public.sgg_pode(auth.uid()) THEN RAISE EXCEPTION 'Sem permissão para importar a frota.'; END IF;

  FOR it IN SELECT * FROM jsonb_array_elements(coalesce(p_aliases, '[]'::jsonb)) LOOP
    INSERT INTO public.frota_locacao_aliases (cliente_cnpj, contrato_comercial, contract_id)
    VALUES (it->>'cliente_cnpj', it->>'contrato_comercial', (it->>'contract_id')::uuid)
    ON CONFLICT (cliente_cnpj, contrato_comercial) DO UPDATE SET contract_id = EXCLUDED.contract_id, updated_at = now();
  END LOOP;

  FOR it IN SELECT * FROM jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) LOOP
    v_contrato := nullif(it->>'contract_id', '')::uuid;
    km_novo := nullif(it->>'km', '')::integer;
    IF coalesce(it->>'veiculo_id', '') = '' THEN
      INSERT INTO public.manut_veiculos (placa, modelo, filial_id, contract_id, km_inicial, km_atual, km_atualizado_em, ativo, observacoes,
        locacao_contrato, locacao_contrato_comercial, locacao_cliente_cnpj, locacao_inicio, locacao_atualizado_em, data_entrada,
        montadora, ano_modelo, chassi, renavam, proprietario, seguradora, locacao_cliente_nome, locacao_tipo_contrato, locacao_termino)
      VALUES (it->>'placa', it->>'modelo', (it->>'filial_id')::uuid, v_contrato, coalesce(km_novo, 0), coalesce(km_novo, 0),
        nullif(it->>'km_em', '')::date, true, it->>'observacoes', it->>'locacao_contrato', it->>'locacao_contrato_comercial',
        it->>'locacao_cliente_cnpj', nullif(it->>'locacao_inicio', '')::date, now(), nullif(it->>'locacao_inicio', '')::date,
        nullif(it->>'montadora', ''), nullif(it->>'ano_modelo', ''), nullif(it->>'chassi', ''), nullif(it->>'renavam', ''),
        nullif(it->>'proprietario', ''), nullif(it->>'seguradora', ''), nullif(it->>'locacao_cliente_nome', ''),
        nullif(it->>'locacao_tipo_contrato', ''), nullif(it->>'locacao_termino', '')::date);
      v_novos := v_novos + 1;
      IF v_contrato IS NOT NULL THEN v_vinc := v_vinc + 1; END IF;
    ELSE
      v_id := (it->>'veiculo_id')::uuid;
      SELECT contract_id, km_atual INTO v_antes, v_km_antes FROM public.manut_veiculos WHERE id = v_id;
      IF NOT FOUND THEN nao_gravados := nao_gravados || (it->>'placa'); CONTINUE; END IF;
      UPDATE public.manut_veiculos SET
        contract_id = coalesce(v_contrato, contract_id),
        km_atual = greatest(km_atual, coalesce(km_novo, 0)),
        km_atualizado_em = CASE WHEN coalesce(km_novo, 0) > km_atual THEN coalesce(nullif(it->>'km_em', '')::date, current_date) ELSE km_atualizado_em END,
        ativo = true,
        observacoes = coalesce(it->>'observacoes', observacoes),
        locacao_contrato = it->>'locacao_contrato',
        locacao_contrato_comercial = it->>'locacao_contrato_comercial',
        locacao_cliente_cnpj = it->>'locacao_cliente_cnpj',
        locacao_inicio = nullif(it->>'locacao_inicio', '')::date,
        locacao_atualizado_em = now(),
        montadora = coalesce(nullif(it->>'montadora', ''), montadora),
        ano_modelo = coalesce(nullif(it->>'ano_modelo', ''), ano_modelo),
        chassi = coalesce(nullif(it->>'chassi', ''), chassi),
        renavam = coalesce(nullif(it->>'renavam', ''), renavam),
        proprietario = coalesce(nullif(it->>'proprietario', ''), proprietario),
        seguradora = coalesce(nullif(it->>'seguradora', ''), seguradora),
        locacao_cliente_nome = coalesce(nullif(it->>'locacao_cliente_nome', ''), locacao_cliente_nome),
        locacao_tipo_contrato = coalesce(nullif(it->>'locacao_tipo_contrato', ''), locacao_tipo_contrato),
        locacao_termino = nullif(it->>'locacao_termino', '')::date,
        updated_at = now()
      WHERE id = v_id;
      GET DIAGNOSTICS n = ROW_COUNT;
      IF n = 0 THEN nao_gravados := nao_gravados || (it->>'placa'); CONTINUE; END IF;
      v_atual := v_atual + 1;
      IF v_contrato IS NOT NULL AND v_antes IS NULL THEN v_vinc := v_vinc + 1; END IF;
      IF v_contrato IS NOT NULL AND v_antes IS NOT NULL AND v_antes <> v_contrato THEN v_trocas := v_trocas + 1; END IF;
      IF coalesce(km_novo, 0) > v_km_antes THEN v_km := v_km + 1; END IF;
    END IF;
  END LOOP;

  FOR it IN SELECT * FROM jsonb_array_elements(coalesce(p_liberar, '[]'::jsonb)) LOOP
    UPDATE public.manut_veiculos SET contract_id = NULL, observacoes = coalesce(it->>'observacoes', observacoes), updated_at = now()
    WHERE id = (it->>'veiculo_id')::uuid;
    GET DIAGNOSTICS n = ROW_COUNT;
    v_lib := v_lib + n;
  END LOOP;

  INSERT INTO public.frota_locacao_importacoes (arquivo_nome, data_relatorio, qtd_linhas, qtd_atualizados, qtd_novos, qtd_vinculados,
    qtd_trocas, qtd_km, qtd_sem_contrato, qtd_liberados, pendencias)
  VALUES (coalesce(p_import->>'arquivo_nome', 'relatorio.xlsx'), nullif(p_import->>'data_relatorio', '')::date,
    coalesce((p_import->>'qtd_linhas')::int, 0), v_atual, v_novos, v_vinc, v_trocas, v_km,
    coalesce((p_import->>'qtd_sem_contrato')::int, 0), v_lib, coalesce(p_import->'pendencias', '[]'::jsonb));

  RETURN jsonb_build_object('atualizados', v_atual, 'novos', v_novos, 'vinculados', v_vinc, 'trocas', v_trocas,
    'km', v_km, 'liberados', v_lib, 'nao_gravados', to_jsonb(nao_gravados));
END;
$$;
REVOKE ALL ON FUNCTION public.importar_relatorio_locacao(jsonb, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.importar_relatorio_locacao(jsonb, jsonb, jsonb, jsonb) TO authenticated, service_role;