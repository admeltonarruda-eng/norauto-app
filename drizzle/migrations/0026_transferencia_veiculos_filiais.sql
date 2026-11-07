CREATE TABLE public.manut_transferencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  veiculo_id uuid NOT NULL REFERENCES public.manut_veiculos(id) ON DELETE CASCADE,
  filial_origem uuid REFERENCES public.filiais(id) ON DELETE SET NULL,
  filial_destino uuid NOT NULL REFERENCES public.filiais(id),
  contrato_anterior uuid REFERENCES public.contracts(id) ON DELETE SET NULL,
  km integer NOT NULL DEFAULT 0,
  data_transferencia date NOT NULL DEFAULT current_date,
  motivo text NOT NULL CHECK (length(btrim(motivo)) BETWEEN 3 AND 500),
  usuario_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.manut_transferencias TO authenticated;
GRANT ALL ON public.manut_transferencias TO service_role;
ALTER TABLE public.manut_transferencias ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_transferencias_ver ON public.manut_transferencias FOR SELECT TO authenticated
  USING (public.sgg_pode(auth.uid()) AND (public.filial_visivel(auth.uid(), filial_origem) OR public.filial_visivel(auth.uid(), filial_destino)));
CREATE INDEX manut_transferencias_veiculo ON public.manut_transferencias(veiculo_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.transferir_veiculo(_veiculo uuid, _destino uuid, _motivo text, _km integer, _manter_contrato boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
  UPDATE manut_veiculos SET filial_id = _destino, km_atual = _km, km_atualizado_em = current_date,
    contract_id = CASE WHEN _manter_contrato THEN contract_id ELSE NULL END
  WHERE id = _veiculo;
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.transferir_veiculo(uuid, uuid, text, integer, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.transferir_veiculo(uuid, uuid, text, integer, boolean) TO authenticated;