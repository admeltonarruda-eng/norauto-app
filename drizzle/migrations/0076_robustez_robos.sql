ALTER TABLE public.automation_locks
  ADD COLUMN IF NOT EXISTS last_status text,
  ADD COLUMN IF NOT EXISTS last_error text,
  ADD COLUMN IF NOT EXISTS last_ok_at timestamptz,
  ADD COLUMN IF NOT EXISTS intervalo_min integer;

ALTER TABLE public.abastecimento_sync_execucoes DROP CONSTRAINT IF EXISTS abastecimento_sync_execucoes_status_check;
ALTER TABLE public.abastecimento_sync_execucoes ADD CONSTRAINT abastecimento_sync_execucoes_status_check CHECK (status = ANY (ARRAY['rodando','ok','parcial','erro','ignorado']));

CREATE OR REPLACE FUNCTION public.fin_trocar_saldos_iniciais(_empresa text, _bancos jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.fin_saldos_iniciais WHERE empresa = _empresa;
  INSERT INTO public.fin_saldos_iniciais (empresa, banco, data, saldo)
  SELECT _empresa, b->>'banco', NULLIF(b->>'data','')::date, (b->>'saldo')::numeric
  FROM jsonb_array_elements(coalesce(_bancos,'[]'::jsonb)) b;
END $$;
REVOKE ALL ON FUNCTION public.fin_trocar_saldos_iniciais(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fin_trocar_saldos_iniciais(text, jsonb) TO service_role;

CREATE TABLE public.consistencia_pendencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chave text NOT NULL UNIQUE,
  tipo text NOT NULL,
  descricao text NOT NULL,
  ref_id uuid,
  filial_id uuid,
  aberta boolean NOT NULL DEFAULT true,
  detectada_em timestamptz NOT NULL DEFAULT now(),
  visto_em timestamptz NOT NULL DEFAULT now(),
  resolvida_em timestamptz
);
GRANT SELECT ON public.consistencia_pendencias TO authenticated;
GRANT ALL ON public.consistencia_pendencias TO service_role;
ALTER TABLE public.consistencia_pendencias ENABLE ROW LEVEL SECURITY;
CREATE POLICY cp_select ON public.consistencia_pendencias FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral') OR public.has_role(auth.uid(),'gestor'));

CREATE OR REPLACE FUNCTION public.consistencia_atualizar()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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

  INSERT INTO consistencia_pendencias (chave, tipo, descricao, ref_id, filial_id, aberta, visto_em, resolvida_em)
  SELECT chave, tipo, descricao, ref_id, filial_id, true, agora, NULL FROM _p
  ON CONFLICT (chave) DO UPDATE SET tipo = EXCLUDED.tipo, descricao = EXCLUDED.descricao, filial_id = EXCLUDED.filial_id,
    aberta = true, visto_em = agora, resolvida_em = NULL;

  UPDATE consistencia_pendencias SET aberta = false, resolvida_em = agora WHERE aberta AND visto_em < agora;

  SELECT jsonb_object_agg(tipo, n) INTO r FROM (SELECT tipo, count(*) n FROM consistencia_pendencias WHERE aberta GROUP BY tipo) x;
  RETURN coalesce(r, '{}'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.consistencia_atualizar() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consistencia_atualizar() TO service_role;