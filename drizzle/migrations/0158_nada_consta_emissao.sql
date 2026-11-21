CREATE OR REPLACE FUNCTION public.nada_consta_montar(_contract uuid, _competencia text, _versao int, _motivo text, _origem text, _user uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c record; k record; meses text[] := ARRAY['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date; emp text; emp_cnpj text; t text; d jsonb; nid uuid;
BEGIN
  SELECT * INTO k FROM nada_consta_config WHERE contract_id = _contract AND ativo;
  IF NOT FOUND THEN RAISE EXCEPTION 'Contrato sem configuração ativa de nada consta'; END IF;
  SELECT contratada, cnpj, empresa_norauto, numero_contrato INTO c FROM contracts WHERE id = _contract;
  emp := upper(coalesce(nullif(btrim(c.empresa_norauto),''),'NORAUTO RENT A CAR S/C LTDA'));
  emp_cnpj := CASE WHEN emp LIKE '%LOG%' THEN NULL ELSE '83.368.837/0001-15' END;
  t := 'DECLARAÇÃO DE NADA CONSTA DE DÉBITOS' || E'\n\n' ||
    'A ' || emp || coalesce(', inscrita no CNPJ nº ' || emp_cnpj, '') || ', na qualidade de Contratada, declara, para os devidos fins, que todos os valores devidos pela ' ||
    upper(c.contratada) || coalesce(', com estabelecimento ' || nullif(btrim(k.endereco_cliente),''), '') || ', decorrentes do ' || k.objeto ||
    ', vinculado à Ordem de Compra/Acordo de Compra nº ' || k.oc || ', encontram-se integralmente pagos e liquidados até a presente data.' || E'\n\n' ||
    'Em razão disso, nada mais é devido pela Contratante à Contratada, a qualquer título, em relação ao objeto acima identificado, inexistindo saldos, parcelas pendentes ou valores de qualquer natureza em aberto.' || E'\n\n' ||
    'A presente declaração é emitida exclusivamente quanto aos valores e ao período acima indicados, não abrangendo obrigações vencidas após a data de sua emissão.' || E'\n\n' ||
    k.cidade || ', ' || extract(day from hoje)::int || ' de ' || meses[extract(month from hoje)::int] || ' de ' || extract(year from hoje)::int || '.';
  d := jsonb_build_object('empresa', emp, 'empresa_cnpj', emp_cnpj, 'cliente', c.contratada, 'cliente_cnpj', c.cnpj, 'contrato', c.numero_contrato, 'oc', k.oc, 'cidade', k.cidade, 'objeto', k.objeto, 'endereco', k.endereco_cliente);
  INSERT INTO nada_consta_declaracoes (emitido_por, origem, contract_id, competencia, versao, motivo_reemissao, data_emissao, dados, texto, sha256)
  VALUES (_user, _origem, _contract, _competencia, _versao, _motivo, hoje, d, t, encode(sha256(convert_to(t,'UTF8')),'hex')) RETURNING id INTO nid;
  RETURN nid;
END $$;
REVOKE ALL ON FUNCTION public.nada_consta_montar(uuid,text,int,text,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nada_consta_montar(uuid,text,int,text,text,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.nada_consta_emitir(_contract uuid, _competencia text, _motivo text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v int;
BEGIN
  IF NOT (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'gerente_geral')) OR NOT user_can_access_contract(auth.uid(), _contract) THEN
    RAISE EXCEPTION 'Sem permissão para emitir nada consta deste contrato'; END IF;
  IF _competencia !~ '^\d{4}-\d{2}$' THEN RAISE EXCEPTION 'Competência inválida'; END IF;
  SELECT coalesce(max(versao),0)+1 INTO v FROM nada_consta_declaracoes WHERE contract_id=_contract AND competencia=_competencia;
  IF v > 1 AND length(btrim(coalesce(_motivo,''))) < 5 THEN RAISE EXCEPTION 'Informe o motivo da reemissão'; END IF;
  RETURN nada_consta_montar(_contract, _competencia, v, CASE WHEN v>1 THEN btrim(_motivo) END, 'manual', auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.nada_consta_emitir(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nada_consta_emitir(uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.tg_nada_consta_ao_enviar()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE comp text;
BEGIN
  IF NEW.status <> 'enviado' OR (TG_OP='UPDATE' AND OLD.status = 'enviado') THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT 1 FROM nada_consta_config WHERE contract_id=NEW.contract_id AND ativo) THEN RETURN NEW; END IF;
  SELECT to_char(periodo_fim,'YYYY-MM') INTO comp FROM measurements WHERE id = NEW.measurement_id;
  IF comp IS NULL OR EXISTS (SELECT 1 FROM nada_consta_declaracoes WHERE contract_id=NEW.contract_id AND competencia=comp) THEN RETURN NEW; END IF;
  BEGIN
    PERFORM nada_consta_montar(NEW.contract_id, comp, 1, NULL, 'automatico', NULL);
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'nada consta não gerado: %', SQLERRM;
  END;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_nada_consta_ao_enviar() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER nada_consta_ao_enviar AFTER INSERT OR UPDATE OF status ON public.measurement_dispatches
  FOR EACH ROW EXECUTE FUNCTION public.tg_nada_consta_ao_enviar();