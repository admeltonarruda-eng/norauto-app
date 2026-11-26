CREATE TABLE public.rp_importacao_historico (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), filial_id uuid NOT NULL,
 abastecimento_id uuid NOT NULL, arquivo text NOT NULL, arquivo_hash text NOT NULL,
 linha integer NOT NULL, fonte jsonb NOT NULL, antes jsonb NOT NULL, depois jsonb NOT NULL,
 acao text NOT NULL, motivo text NOT NULL, criado_por uuid NOT NULL, criado_em timestamptz NOT NULL DEFAULT now(),
 UNIQUE(arquivo_hash,linha,abastecimento_id)
);
GRANT SELECT ON public.rp_importacao_historico TO authenticated;
GRANT ALL ON public.rp_importacao_historico TO service_role;
ALTER TABLE public.rp_importacao_historico ENABLE ROW LEVEL SECURITY;
CREATE POLICY rp_importacao_historico_leitura ON public.rp_importacao_historico FOR SELECT TO authenticated
 USING (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(),filial_id));
CREATE FUNCTION public.rp_importacao_registrar(_id uuid, _esperado jsonb, _dados jsonb, _fonte jsonb, _completar boolean, _motivo text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public AS $$
DECLARE u uuid:=auth.uid(); a public.frota_abastecimentos%ROWTYPE; v record; p record; antes jsonb; depois jsonb; k text; prod text; ac text:='vinculado';
BEGIN
 IF u IS NULL OR NOT public.sgg_pode(u) THEN RAISE EXCEPTION 'Sem permissão para importar'; END IF;
 SELECT * INTO a FROM public.frota_abastecimentos WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR a.filial_id IS NULL OR NOT public.filial_visivel(u,a.filial_id) THEN RAISE EXCEPTION 'Lançamento fora das suas filiais'; END IF;
 IF length(coalesce(_fonte->>'arquivo','')) NOT BETWEEN 1 AND 250 OR coalesce(_fonte->>'hash','') !~ '^[a-f0-9]{64}$' OR coalesce((_fonte->>'linha')::integer,0)<1 THEN RAISE EXCEPTION 'Origem inválida'; END IF;
 IF EXISTS(SELECT 1 FROM public.rp_importacao_historico WHERE arquivo_hash=_fonte->>'hash' AND linha=(_fonte->>'linha')::integer AND abastecimento_id=a.id) THEN RETURN jsonb_build_object('acao','vinculado','repetido',true); END IF;
 IF public.placa_norm(a.placa) IS DISTINCT FROM public.placa_norm(_dados->>'placa') OR a.data IS DISTINCT FROM (_dados->>'data')::date
 OR abs(a.litros-(_dados->>'litros')::numeric)>=0.0005 OR abs(a.valor_total-(_dados->>'valor_total')::numeric)>=0.005
 OR _dados->>'litros' IS NULL OR _dados->>'valor_total' IS NULL THEN RAISE EXCEPTION 'A linha não corresponde ao abastecimento'; END IF;
 antes:=to_jsonb(a);
 IF _completar THEN
  IF NOT(public.has_role(u,'admin') OR public.has_role(u,'gestor') OR public.has_role(u,'gerente_geral')) THEN RAISE EXCEPTION 'Somente admin, gestor ou gerente geral pode confirmar complementos'; END IF;
  IF length(trim(coalesce(_motivo,'')))<5 THEN RAISE EXCEPTION 'Informe o motivo da confirmação'; END IF;
  IF a.validado_fornecedor_em IS NOT NULL OR a.fatura_id IS NOT NULL OR EXISTS(SELECT 1 FROM public.frota_fatura_posto_itens i WHERE i.abastecimento_id=a.id) THEN RAISE EXCEPTION 'Lançamento validado ou vinculado a fatura: apenas consulta'; END IF;
  FOR k IN SELECT jsonb_object_keys(_esperado) LOOP
   IF antes->k IS DISTINCT FROM _esperado->k THEN RAISE EXCEPTION 'O lançamento mudou após a prévia. Refaça a comparação'; END IF;
  END LOOP;
  SELECT id,placa,filial_id INTO v FROM public.manut_veiculos WHERE id=(_dados->>'veiculo_id')::uuid;
  SELECT id,nome,filial_id INTO p FROM public.frota_postos WHERE id=(_dados->>'posto_id')::uuid;
  IF v.id IS NULL OR p.id IS NULL OR v.filial_id IS DISTINCT FROM a.filial_id OR p.filial_id IS DISTINCT FROM a.filial_id OR public.placa_norm(v.placa)<>public.placa_norm(a.placa) THEN RAISE EXCEPTION 'Veículo/posto não corresponde à filial e à placa'; END IF;
  prod:=public.produto_padrao_sql(_dados->>'produto',_dados->>'produto');
  IF a.posto_id IS NOT NULL AND a.posto_id<>p.id THEN RAISE EXCEPTION 'Posto conflitante'; END IF;
  IF a.km>0 AND coalesce((_dados->>'km')::integer,0)>0 AND a.km<>(_dados->>'km')::integer THEN RAISE EXCEPTION 'Km conflitante'; END IF;
  IF nullif(trim(a.combustivel),'') IS NOT NULL AND public.produto_padrao_sql(a.combustivel,a.combustivel) IS DISTINCT FROM prod THEN RAISE EXCEPTION 'Combustível conflitante'; END IF;
  UPDATE public.frota_abastecimentos SET
   km=CASE WHEN coalesce(km,0)<=0 AND coalesce((_dados->>'km')::integer,0)>0 THEN (_dados->>'km')::integer ELSE km END,
   veiculo_id=coalesce(veiculo_id,v.id), posto_id=coalesce(posto_id,p.id), posto=coalesce(nullif(trim(posto),''),p.nome),
   combustivel=coalesce(nullif(trim(combustivel),''),prod),
   motorista=coalesce(nullif(trim(motorista),''),nullif(trim(_dados->>'motorista'),'')),
   nf_numero=coalesce(nullif(trim(nf_numero),''),nullif(trim(_dados->>'nf_numero'),'')) WHERE id=a.id;
  IF coalesce(a.km,0)<=0 AND coalesce((_dados->>'km')::integer,0)>0 AND public.ehcombustivel_sql_ok(prod) THEN
   PERFORM public.subir_km_veiculo(v.id,(_dados->>'km')::integer,'importacao_fornecedor');
  END IF;
  ac:='complementado';
 END IF;
 SELECT to_jsonb(x) INTO depois FROM public.frota_abastecimentos x WHERE id=a.id;
 INSERT INTO public.rp_importacao_historico(filial_id,abastecimento_id,arquivo,arquivo_hash,linha,fonte,antes,depois,acao,motivo,criado_por)
 VALUES(a.filial_id,a.id,_fonte->>'arquivo',_fonte->>'hash',(_fonte->>'linha')::integer,_fonte,antes,depois,ac,coalesce(nullif(trim(_motivo),''),'Vínculo de origem sem alteração do lançamento'),u);
 RETURN jsonb_build_object('acao',ac);
END $$;
REVOKE ALL ON FUNCTION public.rp_importacao_registrar(uuid,jsonb,jsonb,jsonb,boolean,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rp_importacao_registrar(uuid,jsonb,jsonb,jsonb,boolean,text) TO authenticated;
CREATE FUNCTION public.rp_importacao_historico_imutavel() RETURNS trigger LANGUAGE plpgsql SET search_path TO public AS $$ BEGIN RAISE EXCEPTION 'Histórico de importação é imutável'; END $$;
CREATE TRIGGER rp_importacao_historico_imutavel BEFORE UPDATE OR DELETE ON public.rp_importacao_historico FOR EACH ROW EXECUTE FUNCTION public.rp_importacao_historico_imutavel();
REVOKE ALL ON FUNCTION public.rp_importacao_historico_imutavel() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rp_importacao_historico_imutavel() TO service_role;