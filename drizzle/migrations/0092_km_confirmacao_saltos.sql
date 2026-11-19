-- Log de saltos ignorados pelo gatilho
CREATE TABLE public.frota_km_saltos_ignorados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  veiculo_id uuid NOT NULL REFERENCES public.manut_veiculos(id) ON DELETE CASCADE,
  km_tentado integer NOT NULL,
  km_mantido integer,
  origem text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  decisao text CHECK (decisao IN ('aplicado','mantido')),
  decidido_por uuid,
  decidido_em timestamptz,
  motivo text
);
GRANT SELECT ON public.frota_km_saltos_ignorados TO authenticated;
GRANT ALL ON public.frota_km_saltos_ignorados TO service_role;
ALTER TABLE public.frota_km_saltos_ignorados ENABLE ROW LEVEL SECURITY;
CREATE POLICY "km_saltos_ler" ON public.frota_km_saltos_ignorados FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_veiculos v WHERE v.id = veiculo_id));

-- Log de correções passa a registrar também confirmações de lançamento
ALTER TABLE public.frota_km_correcoes
  ADD COLUMN tipo text NOT NULL DEFAULT 'correcao' CHECK (tipo IN ('correcao','confirmacao','salto_aplicado','salto_mantido')),
  ADD COLUMN abastecimento_id uuid REFERENCES public.frota_abastecimentos(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.tg_veiculo_km_protegido() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _origem text := coalesce(nullif(current_setting('app.km_origem', true), ''), 'sistema'); _id uuid;
BEGIN
  IF NEW.km_atual IS NOT DISTINCT FROM OLD.km_atual THEN RETURN NEW; END IF;
  IF coalesce(current_setting('app.km_correcao', true), '') = 'on' THEN RETURN NEW; END IF;
  IF NEW.km_atual < coalesce(OLD.km_atual, 0) THEN
    RAISE EXCEPTION 'O km do veículo só pode ser reduzido pela correção administrativa auditada.';
  END IF;
  IF coalesce(OLD.km_atual, 0) > 0 AND NEW.km_atual - OLD.km_atual > public.km_limite_salto()
     AND coalesce(current_setting('app.km_ok', true), '') <> 'on' THEN
    INSERT INTO frota_km_saltos_ignorados (veiculo_id, km_tentado, km_mantido, origem)
      VALUES (OLD.id, NEW.km_atual, OLD.km_atual, _origem) RETURNING id INTO _id;
    INSERT INTO consistencia_pendencias (chave, tipo, descricao, ref_id, filial_id, aberta, visto_em)
      VALUES ('km_salto_ignorado:'||_id, 'km_salto_ignorado',
        'Veículo '||OLD.placa||': '||_origem||' tentou subir o km de '||OLD.km_atual||' para '||NEW.km_atual||' (acima do limite). km mantido; gestor decide.',
        _id, OLD.filial_id, true, now())
      ON CONFLICT (chave) DO NOTHING;
    NEW.km_atual := OLD.km_atual; NEW.km_atualizado_em := OLD.km_atualizado_em;
    NEW.km_atual_origem := OLD.km_atual_origem; NEW.km_atual_atualizado_em := OLD.km_atual_atualizado_em;
    RETURN NEW;
  END IF;
  NEW.km_atual_origem := _origem;
  NEW.km_atual_atualizado_em := now();
  RETURN NEW;
END $$;

-- Confirmar km de um lançamento marcado como suspeito
CREATE OR REPLACE FUNCTION public.confirmar_km_abastecimento(_abastecimento uuid, _motivo text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _u uuid := auth.uid(); a record; ant integer; novo integer;
BEGIN
  IF _u IS NULL OR NOT (public.has_role(_u, 'admin') OR public.has_role(_u, 'gerente_geral')) THEN
    RAISE EXCEPTION 'Só admin ou gerente geral pode confirmar o km do lançamento.';
  END IF;
  IF _motivo IS NULL OR length(trim(_motivo)) < 5 THEN RAISE EXCEPTION 'Informe o motivo da confirmação.'; END IF;
  SELECT id, veiculo_id, km, km_suspeito INTO a FROM frota_abastecimentos WHERE id = _abastecimento FOR UPDATE;
  IF a.id IS NULL THEN RAISE EXCEPTION 'Lançamento não encontrado.'; END IF;
  IF a.veiculo_id IS NULL OR a.km IS NULL THEN RAISE EXCEPTION 'Lançamento sem veículo ou sem km.'; END IF;
  UPDATE frota_abastecimentos SET km_suspeito = false WHERE veiculo_id = a.veiculo_id AND km = a.km AND km_suspeito;
  SELECT km_atual INTO ant FROM manut_veiculos WHERE id = a.veiculo_id FOR UPDATE;
  novo := greatest(coalesce(ant, 0), a.km);
  IF novo > coalesce(ant, 0) THEN
    PERFORM set_config('app.km_ok', 'on', true);
    PERFORM set_config('app.km_origem', 'confirmacao_admin', true);
    UPDATE manut_veiculos SET km_atual = novo, km_atualizado_em = current_date WHERE id = a.veiculo_id;
    PERFORM set_config('app.km_ok', 'off', true);
    PERFORM set_config('app.km_origem', '', true);
  END IF;
  INSERT INTO frota_km_correcoes (veiculo_id, km_anterior, km_novo, motivo, usuario, tipo, abastecimento_id)
    VALUES (a.veiculo_id, ant, novo, trim(_motivo), _u, 'confirmacao', a.id);
  RETURN novo;
END $$;
REVOKE ALL ON FUNCTION public.confirmar_km_abastecimento(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirmar_km_abastecimento(uuid, text) TO authenticated, service_role;

-- Gestor decide um salto ignorado: aplicar o km tentado ou manter
CREATE OR REPLACE FUNCTION public.decidir_salto_km(_salto uuid, _aplicar boolean, _motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _u uuid := auth.uid(); s record; ant integer;
BEGIN
  IF _u IS NULL OR NOT (public.has_role(_u, 'admin') OR public.has_role(_u, 'gerente_geral')) THEN
    RAISE EXCEPTION 'Só admin ou gerente geral pode decidir o salto de km.';
  END IF;
  IF _motivo IS NULL OR length(trim(_motivo)) < 5 THEN RAISE EXCEPTION 'Informe o motivo da decisão.'; END IF;
  SELECT * INTO s FROM frota_km_saltos_ignorados WHERE id = _salto FOR UPDATE;
  IF s.id IS NULL THEN RAISE EXCEPTION 'Registro não encontrado.'; END IF;
  IF s.decisao IS NOT NULL THEN RAISE EXCEPTION 'Este salto já foi decidido.'; END IF;
  SELECT km_atual INTO ant FROM manut_veiculos WHERE id = s.veiculo_id FOR UPDATE;
  IF _aplicar AND s.km_tentado > coalesce(ant, 0) THEN
    PERFORM set_config('app.km_ok', 'on', true);
    PERFORM set_config('app.km_origem', s.origem || '_aprovado', true);
    UPDATE manut_veiculos SET km_atual = s.km_tentado, km_atualizado_em = current_date WHERE id = s.veiculo_id;
    PERFORM set_config('app.km_ok', 'off', true);
    PERFORM set_config('app.km_origem', '', true);
  END IF;
  UPDATE frota_km_saltos_ignorados SET decisao = CASE WHEN _aplicar THEN 'aplicado' ELSE 'mantido' END,
    decidido_por = _u, decidido_em = now(), motivo = trim(_motivo) WHERE id = _salto;
  UPDATE consistencia_pendencias SET aberta = false, resolvida_em = now() WHERE chave = 'km_salto_ignorado:'||_salto;
  INSERT INTO frota_km_correcoes (veiculo_id, km_anterior, km_novo, motivo, usuario, tipo)
    VALUES (s.veiculo_id, ant, CASE WHEN _aplicar THEN greatest(coalesce(ant,0), s.km_tentado) ELSE ant END, trim(_motivo), _u,
            CASE WHEN _aplicar THEN 'salto_aplicado' ELSE 'salto_mantido' END);
END $$;
REVOKE ALL ON FUNCTION public.decidir_salto_km(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decidir_salto_km(uuid, boolean, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.manut_os_fechamento()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status = 'concluida' AND OLD.status IS DISTINCT FROM 'concluida' THEN
    IF NEW.km_fechamento IS NULL THEN RAISE EXCEPTION 'Informe o hodômetro para encerrar a O.S.'; END IF;
    NEW.concluida_em := coalesce(NEW.concluida_em, now());
    PERFORM set_config('app.km_origem', 'os_fechamento', true);
    UPDATE public.manut_veiculos SET km_atual = NEW.km_fechamento, km_atualizado_em = current_date
      WHERE id = NEW.veiculo_id AND km_atual < NEW.km_fechamento;
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.transferir_veiculo(_veiculo uuid, _destino uuid, _motivo text, _km integer, _manter_contrato boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v record; _id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.sgg_pode(auth.uid()) THEN RAISE EXCEPTION 'Sem permissão para transferir veículos'; END IF;
  SELECT * INTO v FROM manut_veiculos WHERE id = _veiculo FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Veículo não encontrado'; END IF;
  IF NOT public.filial_visivel(auth.uid(), v.filial_id) THEN RAISE EXCEPTION 'Você não tem acesso à filial de origem'; END IF;
  IF NOT v.ativo THEN RAISE EXCEPTION 'Veículo inativo não pode ser transferido'; END IF;
  IF NOT EXISTS (SELECT 1 FROM filiais WHERE id = _destino AND ativo) THEN RAISE EXCEPTION 'Filial de destino inválida'; END IF;
  IF v.filial_id = _destino THEN RAISE EXCEPTION 'O veículo já está nesta filial'; END IF;
  IF _motivo IS NULL OR length(btrim(_motivo)) < 3 THEN RAISE EXCEPTION 'Informe o motivo da transferência'; END IF;
  IF _km IS NULL OR _km < v.km_atual THEN RAISE EXCEPTION 'O km informado não pode ser menor que o km atual (%)', v.km_atual; END IF;
  INSERT INTO manut_transferencias(veiculo_id, filial_origem, filial_destino, contrato_anterior, km, motivo, usuario_id)
    VALUES (_veiculo, v.filial_id, _destino, v.contract_id, _km, btrim(_motivo), auth.uid()) RETURNING id INTO _id;
  PERFORM set_config('app.km_origem', 'transferencia', true);
  UPDATE manut_veiculos SET filial_id = _destino, km_atual = _km, km_atualizado_em = current_date,
    contract_id = CASE WHEN _manter_contrato THEN contract_id ELSE NULL END
  WHERE id = _veiculo;
  RETURN _id;
END $function$;

CREATE OR REPLACE FUNCTION public.importar_relatorio_locacao(p_import jsonb, p_itens jsonb, p_aliases jsonb, p_liberar jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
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
      PERFORM set_config('app.km_origem', 'relatorio_locacao', true);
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
$function$;

CREATE OR REPLACE FUNCTION public.consistencia_atualizar()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE agora timestamptz := now(); r jsonb;
BEGIN
  CREATE TEMP TABLE _p (chave text, tipo text, descricao text, ref_id uuid, filial_id uuid) ON COMMIT DROP;

  INSERT INTO _p SELECT 'abast_sem_veiculo:'||a.id, 'abastecimento_sem_veiculo',
    'Abastecimento de '||to_char(a.data,'DD/MM/YYYY')||' placa '||a.placa||' sem veículo cadastrado', a.id, a.filial_id
  FROM frota_abastecimentos a WHERE a.veiculo_id IS NULL AND a.data > current_date - 90;

  INSERT INTO _p SELECT 'os_sem_nf:'||o.id, 'os_concluida_sem_nf',
    'O.S. '||coalesce(o.numero::text,'?')||' concluída sem nota fiscal lançada', o.id, v.filial_id
  FROM manut_os o LEFT JOIN manut_veiculos v ON v.id = o.veiculo_id
  WHERE o.status = 'concluida' AND NOT EXISTS (SELECT 1 FROM manut_os_fiscal f WHERE f.os_id = o.id AND coalesce(f.nf_numero,'') <> '');

  INSERT INTO _p SELECT 'med_sem_ciclo:'||m.id, 'medicao_aprovada_sem_ciclo',
    'Medição aprovada do contrato '||coalesce(c.numero_contrato,'?')||' ('||coalesce(m.competencia,'')||') sem ciclo de faturamento', m.id, c.filial_id
  FROM measurements m JOIN contracts c ON c.id = m.contract_id
  WHERE m.status = 'aprovado' AND NOT EXISTS (SELECT 1 FROM billing_cycles b WHERE b.measurement_id = m.id);

  INSERT INTO _p SELECT 'doc_venc:'||d.id, CASE WHEN d.validade < current_date THEN 'documento_vencido' ELSE 'documento_vencendo' END,
    t.nome||' do veículo '||coalesce(v.placa,'?')||CASE WHEN d.validade < current_date THEN ' vencido em ' ELSE ' vence em ' END||to_char(d.validade,'DD/MM/YYYY'), d.id, v.filial_id
  FROM (SELECT DISTINCT ON (veiculo_id, tipo_id) * FROM frota_veiculo_documentos ORDER BY veiculo_id, tipo_id, validade DESC NULLS LAST) d
  JOIN frota_doc_tipos t ON t.id = d.tipo_id JOIN manut_veiculos v ON v.id = d.veiculo_id
  WHERE d.validade IS NOT NULL AND d.validade < current_date + 30;

  INSERT INTO _p SELECT 'km_salto:'||a.id, 'km_salto_suspeito',
    'Abastecimento de '||to_char(a.data,'DD/MM/YYYY')||' placa '||a.placa||' com km '||a.km||' acima do limite de salto: hodômetro não foi atualizado. Conferir.', a.id, a.filial_id
  FROM frota_abastecimentos a WHERE a.km_suspeito;

  INSERT INTO _p SELECT 'km_sem_milhar:'||a.id, 'km_sem_milhar',
    'Abastecimento de '||to_char(a.data,'DD/MM/YYYY')||' placa '||a.placa||': km '||a.km||' parece sem milhar. Sugestão: '||coalesce(a.km_sugerido::text,'?')||' (não corrigido automaticamente)', a.id, a.filial_id
  FROM frota_abastecimentos a WHERE a.km_alerta = 'sem_milhar';

  INSERT INTO _p SELECT 'km_revisao:'||a.id, 'km_revisao',
    'Abastecimento do motorista em '||to_char(a.data,'DD/MM/YYYY')||' placa '||a.placa||' com km '||a.km||' abaixo do km atual do veículo: revisar.', a.id, a.filial_id
  FROM frota_abastecimentos a WHERE a.km_alerta = 'revisao';

  INSERT INTO _p SELECT 'km_salto_ignorado:'||s.id, 'km_salto_ignorado',
    'Veículo '||v.placa||': '||s.origem||' tentou subir o km de '||coalesce(s.km_mantido::text,'?')||' para '||s.km_tentado||' (acima do limite). km mantido; gestor decide.', s.id, v.filial_id
  FROM frota_km_saltos_ignorados s JOIN manut_veiculos v ON v.id = s.veiculo_id WHERE s.decisao IS NULL;

  INSERT INTO consistencia_pendencias (chave, tipo, descricao, ref_id, filial_id, aberta, visto_em, resolvida_em)
  SELECT chave, tipo, descricao, ref_id, filial_id, true, agora, NULL FROM _p
  ON CONFLICT (chave) DO UPDATE SET tipo = EXCLUDED.tipo, descricao = EXCLUDED.descricao, filial_id = EXCLUDED.filial_id,
    aberta = true, visto_em = agora, resolvida_em = NULL;

  UPDATE consistencia_pendencias SET aberta = false, resolvida_em = agora WHERE aberta AND visto_em < agora;

  SELECT jsonb_object_agg(tipo, n) INTO r FROM (SELECT tipo, count(*) n FROM consistencia_pendencias WHERE aberta GROUP BY tipo) x;
  RETURN coalesce(r, '{}'::jsonb);
END $function$;