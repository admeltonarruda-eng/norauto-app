-- Parâmetro do limite de salto
CREATE TABLE public.frota_km_parametros (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  limite_salto integer NOT NULL DEFAULT 3000 CHECK (limite_salto > 0),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_por uuid
);
GRANT SELECT, UPDATE ON public.frota_km_parametros TO authenticated;
GRANT ALL ON public.frota_km_parametros TO service_role;
ALTER TABLE public.frota_km_parametros ENABLE ROW LEVEL SECURITY;
CREATE POLICY "km_param_ler" ON public.frota_km_parametros FOR SELECT TO authenticated USING (true);
CREATE POLICY "km_param_editar" ON public.frota_km_parametros FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral'))
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral'));
INSERT INTO public.frota_km_parametros (id) VALUES (true) ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.km_limite_salto() RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT coalesce((SELECT limite_salto FROM frota_km_parametros WHERE id), 3000) $$;
REVOKE ALL ON FUNCTION public.km_limite_salto() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.km_limite_salto() TO authenticated, service_role;

-- Log das correções administrativas
CREATE TABLE public.frota_km_correcoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  veiculo_id uuid NOT NULL REFERENCES public.manut_veiculos(id) ON DELETE CASCADE,
  km_anterior integer,
  km_novo integer NOT NULL,
  motivo text NOT NULL,
  usuario uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.frota_km_correcoes TO authenticated;
GRANT ALL ON public.frota_km_correcoes TO service_role;
ALTER TABLE public.frota_km_correcoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "km_correcoes_ler" ON public.frota_km_correcoes FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_veiculos v WHERE v.id = veiculo_id));

-- Novas colunas
ALTER TABLE public.manut_veiculos
  ADD COLUMN km_atual_origem text,
  ADD COLUMN km_atual_atualizado_em timestamptz;
ALTER TABLE public.frota_abastecimentos
  ADD COLUMN km_suspeito boolean NOT NULL DEFAULT false,
  ADD COLUMN km_alerta text CHECK (km_alerta IN ('sem_milhar','revisao')),
  ADD COLUMN km_sugerido integer;

-- Backfill da origem do km atual
UPDATE public.manut_veiculos v SET
  km_atual_origem = CASE
    WHEN EXISTS (SELECT 1 FROM public.frota_abastecimentos a WHERE a.veiculo_id = v.id AND a.km = v.km_atual) THEN 'abastecimento'
    WHEN EXISTS (SELECT 1 FROM public.manut_os o WHERE o.veiculo_id = v.id AND o.km_fechamento = v.km_atual) THEN 'os'
    WHEN v.km_atual = v.km_inicial THEN 'cadastro'
    ELSE 'desconhecido' END,
  km_atual_atualizado_em = v.km_atualizado_em::timestamptz;

CREATE INDEX IF NOT EXISTS frota_abast_veic_km_idx ON public.frota_abastecimentos (veiculo_id, km);

-- Último km válido de um veículo até uma data
CREATE OR REPLACE FUNCTION public.km_ultimo_valido(_veiculo uuid, _ate date DEFAULT NULL, _exceto uuid DEFAULT NULL)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.km FROM frota_abastecimentos a
   WHERE a.veiculo_id = _veiculo AND a.km IS NOT NULL AND a.km > 0 AND NOT a.km_suspeito
     AND a.km_alerta IS DISTINCT FROM 'sem_milhar'
     AND (_ate IS NULL OR a.data <= _ate) AND (_exceto IS NULL OR a.id <> _exceto)
   ORDER BY a.data DESC, a.km DESC LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.km_ultimo_valido(uuid, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.km_ultimo_valido(uuid, date, uuid) TO authenticated, service_role;

-- Flag "km sem milhar" em cada abastecimento (só aponta, nunca corrige)
CREATE OR REPLACE FUNCTION public.tg_abast_km_alerta() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ref integer; atual integer;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.km IS NOT DISTINCT FROM OLD.km AND NEW.veiculo_id IS NOT DISTINCT FROM OLD.veiculo_id THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN NEW.km_suspeito := false; END IF; -- km mudou: reavaliado na próxima subida
  IF NEW.km_alerta = 'revisao' AND TG_OP = 'INSERT' THEN RETURN NEW; END IF;
  NEW.km_alerta := NULL; NEW.km_sugerido := NULL;
  IF NEW.km IS NULL OR NEW.km <= 0 OR NEW.veiculo_id IS NULL THEN RETURN NEW; END IF;
  SELECT km_atual INTO atual FROM manut_veiculos WHERE id = NEW.veiculo_id;
  ref := coalesce(public.km_ultimo_valido(NEW.veiculo_id, NEW.data, NEW.id), atual);
  IF ref IS NULL OR ref < 10000 THEN RETURN NEW; END IF;
  IF abs(NEW.km - ref / 1000.0) <= 5 OR (coalesce(atual, 0) > 0 AND NEW.km < atual * 0.01) THEN
    NEW.km_alerta := 'sem_milhar';
    NEW.km_sugerido := CASE WHEN NEW.km * 1000 >= ref THEN NEW.km * 1000 ELSE ref END;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_abast_km_alerta() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER frota_abast_km_alerta BEFORE INSERT OR UPDATE OF km, veiculo_id ON public.frota_abastecimentos
  FOR EACH ROW EXECUTE FUNCTION public.tg_abast_km_alerta();

-- Backfill do alerta "sem milhar" nos lançamentos existentes (só marca)
UPDATE public.frota_abastecimentos a SET km_alerta = 'sem_milhar', km_sugerido = a.km * 1000
  FROM public.manut_veiculos v
 WHERE v.id = a.veiculo_id AND a.km > 0 AND a.km < 1000 AND v.km_atual >= 10000 AND a.km < v.km_atual * 0.01;

-- Proteção central do hodômetro
CREATE OR REPLACE FUNCTION public.tg_veiculo_km_protegido() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.km_atual IS NOT DISTINCT FROM OLD.km_atual THEN RETURN NEW; END IF;
  IF coalesce(current_setting('app.km_correcao', true), '') = 'on' THEN RETURN NEW; END IF;
  IF NEW.km_atual < coalesce(OLD.km_atual, 0) THEN
    RAISE EXCEPTION 'O km do veículo só pode ser reduzido pela correção administrativa auditada.';
  END IF;
  IF coalesce(OLD.km_atual, 0) > 0 AND NEW.km_atual - OLD.km_atual > public.km_limite_salto()
     AND coalesce(current_setting('app.km_ok', true), '') <> 'on' THEN
    -- salto acima do limite: mantém o km anterior
    NEW.km_atual := OLD.km_atual; NEW.km_atualizado_em := OLD.km_atualizado_em;
    NEW.km_atual_origem := OLD.km_atual_origem; NEW.km_atual_atualizado_em := OLD.km_atual_atualizado_em;
    RETURN NEW;
  END IF;
  NEW.km_atual_origem := coalesce(nullif(current_setting('app.km_origem', true), ''), 'sistema');
  NEW.km_atual_atualizado_em := now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_veiculo_km_protegido() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER manut_veiculos_km_protegido BEFORE UPDATE OF km_atual ON public.manut_veiculos
  FOR EACH ROW EXECUTE FUNCTION public.tg_veiculo_km_protegido();

-- Única forma de subir o hodômetro
CREATE OR REPLACE FUNCTION public.subir_km_veiculo(_veiculo uuid, _km integer, _origem text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _u uuid := auth.uid(); v record; lim integer := public.km_limite_salto(); alvo integer; st text := 'atualizado';
BEGIN
  SELECT id, km_atual, filial_id INTO v FROM manut_veiculos WHERE id = _veiculo FOR UPDATE;
  IF v.id IS NULL THEN RETURN 'veiculo_nao_encontrado'; END IF;
  IF _u IS NOT NULL AND NOT (public.ve_tudo(_u) OR public.filial_visivel(_u, v.filial_id) OR public.veiculo_qr_ok(_u, v.filial_id)) THEN
    RAISE EXCEPTION 'Sem acesso a este veículo.';
  END IF;
  IF _km IS NULL OR _km <= coalesce(v.km_atual, 0) THEN RETURN 'sem_mudanca'; END IF;
  alvo := _km;
  IF EXISTS (SELECT 1 FROM frota_abastecimentos WHERE veiculo_id = _veiculo AND km = _km AND km_suspeito)
     OR (coalesce(v.km_atual, 0) > 0 AND _km - v.km_atual > lim) THEN
    UPDATE frota_abastecimentos SET km_suspeito = true WHERE veiculo_id = _veiculo AND km = _km AND NOT km_suspeito;
    SELECT max(km) INTO alvo FROM frota_abastecimentos
     WHERE veiculo_id = _veiculo AND NOT km_suspeito AND km_alerta IS DISTINCT FROM 'sem_milhar'
       AND km > coalesce(v.km_atual, 0) AND km <= coalesce(v.km_atual, 0) + lim;
    IF alvo IS NULL THEN RETURN 'suspeito'; END IF;
    st := 'suspeito_parcial';
  END IF;
  PERFORM set_config('app.km_ok', 'on', true);
  PERFORM set_config('app.km_origem', coalesce(nullif(trim(_origem), ''), 'desconhecido'), true);
  UPDATE manut_veiculos SET km_atual = alvo, km_atualizado_em = current_date WHERE id = _veiculo;
  PERFORM set_config('app.km_ok', 'off', true);
  PERFORM set_config('app.km_origem', '', true);
  RETURN st;
END $$;
REVOKE ALL ON FUNCTION public.subir_km_veiculo(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.subir_km_veiculo(uuid, integer, text) TO authenticated, service_role;

-- Única forma de reduzir o hodômetro
CREATE OR REPLACE FUNCTION public.corrigir_km_veiculo(_veiculo uuid, _km integer, _motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _u uuid := auth.uid(); ant integer;
BEGIN
  IF _u IS NULL OR NOT (public.has_role(_u, 'admin') OR public.has_role(_u, 'gerente_geral')) THEN
    RAISE EXCEPTION 'Só admin ou gerente geral pode corrigir o km do veículo.';
  END IF;
  IF _motivo IS NULL OR length(trim(_motivo)) < 5 THEN RAISE EXCEPTION 'Informe o motivo da correção.'; END IF;
  IF _km IS NULL OR _km < 0 THEN RAISE EXCEPTION 'Informe um km válido.'; END IF;
  SELECT km_atual INTO ant FROM manut_veiculos WHERE id = _veiculo FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Veículo não encontrado.'; END IF;
  PERFORM set_config('app.km_correcao', 'on', true);
  UPDATE manut_veiculos SET km_atual = _km, km_atualizado_em = current_date,
    km_atual_origem = 'correcao_admin', km_atual_atualizado_em = now() WHERE id = _veiculo;
  PERFORM set_config('app.km_correcao', 'off', true);
  INSERT INTO frota_km_correcoes (veiculo_id, km_anterior, km_novo, motivo, usuario) VALUES (_veiculo, ant, _km, trim(_motivo), _u);
END $$;
REVOKE ALL ON FUNCTION public.corrigir_km_veiculo(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.corrigir_km_veiculo(uuid, integer, text) TO authenticated, service_role;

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
  _ult integer;
  _alerta text;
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
    _ult := public.km_ultimo_valido(v.id);
    IF _ult IS NULL OR _km < _ult OR _km - _ult > public.km_limite_salto() THEN
      RAISE EXCEPTION 'O km informado (%) é menor que o último registrado para o veículo (%). Confira o hodômetro.', _km, v.km_atual;
    END IF;
    _alerta := 'revisao'; -- coerente com o último abastecimento válido: aceito, pendente de revisão
  END IF;
  IF _data IS NULL OR _data > _hoje OR _data < _hoje - 3 THEN RAISE EXCEPTION 'A data deve ser de hoje ou dos últimos 3 dias.'; END IF;
  -- Duplicidade com qualquer fonte (motorista, planilha, fatura, manual): mesmo veículo, dia e litros.
  IF EXISTS (SELECT 1 FROM public.frota_abastecimentos a
              WHERE (a.veiculo_id = v.id OR public.placa_norm(a.placa) = public.placa_norm(v.placa))
                AND a.data = _data AND round(a.litros, 2) = round(_litros, 2)) THEN
    RAISE EXCEPTION 'Este abastecimento já foi lançado (mesmo veículo, dia e litros). Não é permitido lançar em duplicidade.';
  END IF;
  SELECT coalesce(nullif(p.full_name, ''), p.email) INTO _nome FROM public.profiles p WHERE p.id = _u;
  INSERT INTO public.frota_abastecimentos (origem, origem_id, veiculo_id, filial_id, placa, data, litros, valor_total, km, combustivel, posto, motorista, lancado_por, foto_bomba, foto_hodometro, foto_cupom, km_alerta)
  VALUES ('motorista_qr', gen_random_uuid()::text, v.id, v.filial_id, v.placa, _data, round(_litros, 2), round(_valor, 2), _km, upper(nullif(trim(_combustivel), '')), nullif(trim(_posto), ''), _nome, _u, _fotos[1], _fotos[2], _fotos[3], _alerta)
  RETURNING id INTO _id;
  PERFORM public.subir_km_veiculo(v.id, _km, 'motorista_qr');
  RETURN _id;
END $function$;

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

  INSERT INTO consistencia_pendencias (chave, tipo, descricao, ref_id, filial_id, aberta, visto_em, resolvida_em)
  SELECT chave, tipo, descricao, ref_id, filial_id, true, agora, NULL FROM _p
  ON CONFLICT (chave) DO UPDATE SET tipo = EXCLUDED.tipo, descricao = EXCLUDED.descricao, filial_id = EXCLUDED.filial_id,
    aberta = true, visto_em = agora, resolvida_em = NULL;

  UPDATE consistencia_pendencias SET aberta = false, resolvida_em = agora WHERE aberta AND visto_em < agora;

  SELECT jsonb_object_agg(tipo, n) INTO r FROM (SELECT tipo, count(*) n FROM consistencia_pendencias WHERE aberta GROUP BY tipo) x;
  RETURN coalesce(r, '{}'::jsonb);
END $function$;