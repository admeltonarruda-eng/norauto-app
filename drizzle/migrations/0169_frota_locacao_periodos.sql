CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE public.frota_locacao_periodos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  veiculo_id uuid REFERENCES public.manut_veiculos(id),
  placa text NOT NULL,
  contract_id uuid NOT NULL REFERENCES public.contracts(id),
  fatura_numero text NOT NULL,
  emissao date, vencimento date,
  periodo_inicio date NOT NULL, periodo_fim date NOT NULL,
  valor numeric(14,2) NOT NULL,
  tipo text NOT NULL DEFAULT 'locacao' CHECK (tipo IN ('locacao','reembolso')),
  os_numero text, descricao text,
  arquivo_nome text, arquivo_sha256 text,
  confirmacoes jsonb NOT NULL DEFAULT '[]'::jsonb,
  estornado_em timestamptz, estorno_motivo text, estornado_por uuid,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (periodo_fim >= periodo_inicio)
);
ALTER TABLE public.frota_locacao_periodos ADD CONSTRAINT frota_locacao_periodos_sem_sobreposicao
  EXCLUDE USING gist (placa WITH =, daterange(periodo_inicio, periodo_fim, '[]') WITH &&) WHERE (tipo = 'locacao' AND estornado_em IS NULL);
CREATE INDEX ON public.frota_locacao_periodos (contract_id, periodo_inicio);
CREATE INDEX ON public.frota_locacao_periodos (veiculo_id);
GRANT SELECT ON public.frota_locacao_periodos TO authenticated;
GRANT ALL ON public.frota_locacao_periodos TO service_role;
ALTER TABLE public.frota_locacao_periodos ENABLE ROW LEVEL SECURITY;
CREATE POLICY flp_select ON public.frota_locacao_periodos FOR SELECT TO authenticated
  USING (public.user_can_access_contract(auth.uid(), contract_id));

CREATE OR REPLACE FUNCTION public.importar_fatura_locacao(p_contract uuid, p_itens jsonb, p_confirmacoes jsonb DEFAULT '[]'::jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Faça login.'; END IF;
  IF NOT (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'gerente_geral') OR has_role(auth.uid(),'gestor')) THEN
    RAISE EXCEPTION 'Seu perfil não pode lançar faturas de locação.'; END IF;
  IF NOT user_can_access_contract(auth.uid(), p_contract) THEN RAISE EXCEPTION 'Sem acesso a este contrato.'; END IF;
  INSERT INTO frota_locacao_periodos (veiculo_id, placa, contract_id, fatura_numero, emissao, vencimento, periodo_inicio, periodo_fim, valor, tipo, os_numero, descricao, arquivo_nome, arquivo_sha256, confirmacoes, user_id)
  SELECT NULLIF(i->>'veiculo_id','')::uuid, upper(regexp_replace(i->>'placa','[^A-Za-z0-9]','','g')), p_contract, i->>'fatura_numero',
         NULLIF(i->>'emissao','')::date, NULLIF(i->>'vencimento','')::date, (i->>'periodo_inicio')::date, (i->>'periodo_fim')::date,
         (i->>'valor')::numeric, coalesce(i->>'tipo','locacao'), i->>'os_numero', left(i->>'descricao',500), i->>'arquivo_nome', i->>'arquivo_sha256', coalesce(p_confirmacoes,'[]'::jsonb), auth.uid()
  FROM jsonb_array_elements(p_itens) i;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
EXCEPTION WHEN exclusion_violation THEN
  RAISE EXCEPTION 'Um dos veículos já tem período de locação lançado que se sobrepõe a este.';
END $$;
REVOKE ALL ON FUNCTION public.importar_fatura_locacao(uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.importar_fatura_locacao(uuid, jsonb, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.estornar_periodo_locacao(p_id uuid, p_motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c uuid;
BEGIN
  IF coalesce(length(trim(p_motivo)),0) < 5 THEN RAISE EXCEPTION 'Informe o motivo do estorno.'; END IF;
  IF NOT (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'gerente_geral') OR has_role(auth.uid(),'gestor')) THEN RAISE EXCEPTION 'Sem permissão.'; END IF;
  SELECT contract_id INTO c FROM frota_locacao_periodos WHERE id = p_id AND estornado_em IS NULL;
  IF c IS NULL OR NOT user_can_access_contract(auth.uid(), c) THEN RAISE EXCEPTION 'Período não encontrado.'; END IF;
  UPDATE frota_locacao_periodos SET estornado_em = now(), estorno_motivo = p_motivo, estornado_por = auth.uid() WHERE id = p_id;
END $$;
REVOKE ALL ON FUNCTION public.estornar_periodo_locacao(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.estornar_periodo_locacao(uuid, text) TO authenticated;