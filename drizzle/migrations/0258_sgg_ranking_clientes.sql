-- Ranking recebido do cliente; não substitui notas de auditoria nem calcula posições.
CREATE TABLE public.sgg_rankings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), contract_id uuid NOT NULL REFERENCES public.contracts(id),
 cliente_nome text NOT NULL, dados jsonb NOT NULL, status text NOT NULL DEFAULT 'rascunho' CHECK(status IN ('rascunho','concluido')),
 revisao integer NOT NULL DEFAULT 1, created_by uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sgg_rankings_contrato ON public.sgg_rankings(contract_id,created_at);
CREATE TABLE public.sgg_ranking_modelos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nome text NOT NULL CHECK(length(trim(nome))>0),
 contract_id uuid REFERENCES public.contracts(id), anterior_id uuid REFERENCES public.sgg_ranking_modelos(id),
 itens jsonb NOT NULL CHECK(jsonb_typeof(itens)='array'), ativo boolean NOT NULL DEFAULT true,
 created_by uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.sgg_ranking_eventos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ranking_id uuid NOT NULL REFERENCES public.sgg_rankings(id),
 tipo text NOT NULL, motivo text, antes jsonb, depois jsonb, usuario_id uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.sgg_ranking_corporativas (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), descricao text NOT NULL CHECK(length(trim(descricao))>0),
 created_by uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.sgg_ranking_execucoes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), corporativa_id uuid NOT NULL REFERENCES public.sgg_ranking_corporativas(id),
 ranking_id uuid NOT NULL REFERENCES public.sgg_rankings(id), acao_id uuid NOT NULL UNIQUE REFERENCES public.sgg_acoes(id),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(corporativa_id,ranking_id)
);
CREATE OR REPLACE FUNCTION public.sgg_ranking_acesso(_contrato uuid, _acao text DEFAULT 'ver') RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND public.sgg_pode(auth.uid()) AND public.tem_permissao(auth.uid(),'sgg',_acao)
 AND EXISTS(SELECT 1 FROM public.contracts c WHERE c.id=_contrato AND
 CASE WHEN _acao='ver' THEN public.contrato_filial_ok(auth.uid(),c.filial_id,c.id)
 ELSE public.ve_tudo(auth.uid()) OR c.filial_id IN(SELECT public.filiais_permitidas(auth.uid()))
 OR EXISTS(SELECT 1 FROM public.contract_filiais cf WHERE cf.contract_id=c.id AND cf.filial_id IN(SELECT public.filiais_permitidas(auth.uid()))) END)
$$;
REVOKE ALL ON FUNCTION public.sgg_ranking_acesso(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sgg_ranking_acesso(uuid,text) TO authenticated;
ALTER TABLE public.sgg_rankings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sgg_ranking_modelos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sgg_ranking_eventos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sgg_ranking_corporativas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sgg_ranking_execucoes ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.sgg_rankings,public.sgg_ranking_modelos,public.sgg_ranking_eventos,public.sgg_ranking_corporativas,public.sgg_ranking_execucoes TO authenticated;
CREATE POLICY ranking_ler ON public.sgg_rankings FOR SELECT TO authenticated USING(public.sgg_ranking_acesso(contract_id));
CREATE POLICY ranking_modelo_ler ON public.sgg_ranking_modelos FOR SELECT TO authenticated USING(
 public.sgg_pode(auth.uid()) AND public.tem_permissao(auth.uid(),'sgg','ver') AND (contract_id IS NULL OR public.sgg_ranking_acesso(contract_id)));
CREATE POLICY ranking_evento_ler ON public.sgg_ranking_eventos FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.sgg_rankings r WHERE r.id=ranking_id));
CREATE POLICY ranking_exec_ler ON public.sgg_ranking_execucoes FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.sgg_rankings r WHERE r.id=ranking_id) AND EXISTS(SELECT 1 FROM public.sgg_acoes a WHERE a.id=acao_id));
CREATE POLICY ranking_corp_ler ON public.sgg_ranking_corporativas FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.sgg_ranking_execucoes e WHERE e.corporativa_id=sgg_ranking_corporativas.id));

CREATE OR REPLACE FUNCTION public.sgg_ranking_validar(_d jsonb,_final boolean) RETURNS void
LANGUAGE plpgsql SET search_path=public AS $$
DECLARE i jsonb; p text; n text;
BEGIN
 IF jsonb_typeof(_d) IS DISTINCT FROM 'object' OR length(trim(coalesce(_d->>'titulo','')))=0 THEN RAISE EXCEPTION 'Informe o título.'; END IF;
 IF jsonb_typeof(_d->'itens') IS DISTINCT FROM 'array' OR jsonb_array_length(_d->'itens')>500 THEN RAISE EXCEPTION 'Itens inválidos (máximo 500).'; END IF;
 FOR i IN SELECT value FROM jsonb_array_elements(_d->'itens') LOOP
  IF length(trim(coalesce(i->>'descricao','')))=0 OR coalesce(i->>'id','') !~ '^[0-9a-fA-F-]{36}$' THEN RAISE EXCEPTION 'Preencha descrição e identificação dos itens.'; END IF;
 END LOOP;
 IF (SELECT count(*) FROM jsonb_array_elements(_d->'itens')) <> (SELECT count(DISTINCT value->>'id') FROM jsonb_array_elements(_d->'itens')) THEN RAISE EXCEPTION 'Identificadores repetidos.'; END IF;
 p:=nullif(_d->>'posicao',''); n:=nullif(_d->>'participantes','');
 IF (p IS NOT NULL AND (p !~ '^[0-9]{1,9}$' OR p::numeric<1)) OR (n IS NOT NULL AND (n !~ '^[0-9]{1,9}$' OR n::numeric<1)) THEN RAISE EXCEPTION 'Posição e participantes devem ser inteiros positivos.'; END IF;
 IF p IS NOT NULL AND n IS NOT NULL AND p::numeric>n::numeric THEN RAISE EXCEPTION 'Posição maior que participantes.'; END IF;
 IF length(trim(coalesce(_d->>'nota','')))>0 AND length(trim(coalesce(_d->>'escala','')))=0 THEN RAISE EXCEPTION 'Informe a escala/unidade da nota.'; END IF;
 IF _final AND (length(trim(coalesce(_d->>'periodo','')))=0 OR length(trim(coalesce(_d->>'fonte','')))=0 OR coalesce(_d->>'data','') !~ '^\d{4}-\d{2}-\d{2}$') THEN RAISE EXCEPTION 'Finalização exige período, data e fonte.'; END IF;
 IF coalesce(_d->>'data','')<>'' THEN PERFORM (_d->>'data')::date; END IF;
END $$;
REVOKE ALL ON FUNCTION public.sgg_ranking_validar(jsonb,boolean) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.sgg_ranking_salvar(_id uuid,_contrato uuid,_dados jsonb,_revisao integer,_finalizar boolean DEFAULT false) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.sgg_rankings%ROWTYPE; novo uuid; cliente text;
BEGIN
 IF NOT public.sgg_ranking_acesso(_contrato,'editar') THEN RAISE EXCEPTION 'Sem acesso ao contrato.'; END IF;
 IF _finalizar AND NOT public.tem_permissao(auth.uid(),'sgg','aprovar') THEN RAISE EXCEPTION 'Sem permissão para finalizar.'; END IF;
 PERFORM public.sgg_ranking_validar(_dados,_finalizar);
 SELECT contratada INTO cliente FROM public.contracts WHERE id=_contrato;
 IF _id IS NULL THEN
  INSERT INTO public.sgg_rankings(contract_id,cliente_nome,dados,status) VALUES(_contrato,cliente,_dados,CASE WHEN _finalizar THEN 'concluido' ELSE 'rascunho' END) RETURNING id INTO novo;
 ELSE
  SELECT * INTO r FROM public.sgg_rankings WHERE id=_id FOR UPDATE;
  IF NOT FOUND OR r.contract_id<>_contrato OR r.status<>'rascunho' OR _revisao IS NULL OR r.revisao<>_revisao THEN RAISE EXCEPTION 'Avaliação alterada, concluída ou indisponível. Recarregue.'; END IF;
  UPDATE public.sgg_rankings SET dados=_dados,status=CASE WHEN _finalizar THEN 'concluido' ELSE 'rascunho' END,revisao=revisao+1,updated_at=now() WHERE id=_id RETURNING id INTO novo;
 END IF;
 INSERT INTO public.sgg_ranking_eventos(ranking_id,tipo,antes,depois) VALUES(novo,CASE WHEN _finalizar THEN 'finalizado' ELSE 'salvo' END,to_jsonb(r),_dados);
 RETURN novo;
END $$;
CREATE OR REPLACE FUNCTION public.sgg_ranking_reabrir(_id uuid,_motivo text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.sgg_rankings%ROWTYPE;
BEGIN
 SELECT * INTO r FROM public.sgg_rankings WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR NOT public.sgg_ranking_acesso(r.contract_id,'editar') OR NOT public.tem_permissao(auth.uid(),'sgg','aprovar') THEN RAISE EXCEPTION 'Sem permissão para reabrir.'; END IF;
 IF r.status<>'concluido' OR length(trim(coalesce(_motivo,'')))<10 THEN RAISE EXCEPTION 'Informe motivo com pelo menos 10 caracteres para reabrir avaliação concluída.'; END IF;
 UPDATE public.sgg_rankings SET status='rascunho',revisao=revisao+1,updated_at=now() WHERE id=_id;
 INSERT INTO public.sgg_ranking_eventos(ranking_id,tipo,motivo,antes) VALUES(_id,'reaberto',trim(_motivo),to_jsonb(r));
END $$;
CREATE OR REPLACE FUNCTION public.sgg_ranking_modelo_criar(_nome text,_contrato uuid,_itens jsonb,_anterior uuid DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE novo uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT coalesce(public.sgg_pode(auth.uid()),false) OR NOT coalesce(public.tem_permissao(auth.uid(),'sgg','editar'),false) THEN RAISE EXCEPTION 'Sem permissão.'; END IF;
 IF _contrato IS NULL THEN
  IF NOT(public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral')) THEN RAISE EXCEPTION 'Somente gestão publica padrão global.'; END IF;
 ELSIF NOT public.sgg_ranking_acesso(_contrato,'editar') THEN RAISE EXCEPTION 'Sem acesso ao contrato.'; END IF;
 IF _anterior IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.sgg_ranking_modelos m WHERE m.id=_anterior AND (m.contract_id IS NULL OR public.sgg_ranking_acesso(m.contract_id))) THEN RAISE EXCEPTION 'Modelo de origem indisponível.'; END IF;
 PERFORM public.sgg_ranking_validar(jsonb_build_object('titulo',_nome,'itens',_itens),false);
 -- Publicação contém configuração, nunca resultados e observações do cliente.
 INSERT INTO public.sgg_ranking_modelos(nome,contract_id,anterior_id,itens)
 VALUES(trim(_nome),_contrato,_anterior,(SELECT coalesce(jsonb_agg(jsonb_build_object('id',value->>'id','categoria',value->>'categoria','descricao',value->>'descricao','referencia',value->>'referencia','resultado','','nota','','observacao','')),'[]'::jsonb) FROM jsonb_array_elements(_itens))) RETURNING id INTO novo;
 RETURN novo;
END $$;
CREATE OR REPLACE FUNCTION public.sgg_ranking_acao_conjunta(_descricao text,_rankings uuid[],_responsavel text,_prazo date,_prioridade text DEFAULT 'media') RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE corp uuid; rid uuid; r public.sgg_rankings%ROWTYPE; aid uuid; filial uuid;
BEGIN
 IF auth.uid() IS NULL OR array_position(_rankings,NULL) IS NOT NULL OR coalesce(array_length(_rankings,1),0)=0 OR array_length(_rankings,1)>100 OR length(trim(coalesce(_descricao,'')))=0 OR _prioridade IS NULL OR _prioridade NOT IN('alta','media','baixa') THEN RAISE EXCEPTION 'Ação ou destinos inválidos.'; END IF;
 -- Bloqueia destinos em ordem estável e revalida cada contrato antes de qualquer efeito.
 FOR r IN SELECT * FROM public.sgg_rankings WHERE id=ANY(_rankings) ORDER BY id FOR UPDATE LOOP
  IF NOT public.sgg_ranking_acesso(r.contract_id,'editar') THEN RAISE EXCEPTION 'Destino sem autorização.'; END IF;
 END LOOP;
 IF (SELECT count(*) FROM public.sgg_rankings WHERE id=ANY(_rankings))<>(SELECT count(DISTINCT x) FROM unnest(_rankings) x) THEN RAISE EXCEPTION 'Avaliação de destino não encontrada.'; END IF;
 IF (SELECT count(DISTINCT contract_id) FROM public.sgg_rankings WHERE id=ANY(_rankings))<>(SELECT count(DISTINCT x) FROM unnest(_rankings) x) THEN RAISE EXCEPTION 'Escolha apenas uma avaliação por contrato para a mesma ação.'; END IF;
 INSERT INTO public.sgg_ranking_corporativas(descricao) VALUES(trim(_descricao)) RETURNING id INTO corp;
 FOR rid IN SELECT DISTINCT x FROM unnest(_rankings) x LOOP
  SELECT * INTO r FROM public.sgg_rankings WHERE id=rid;
  SELECT c.filial_id INTO filial FROM public.contracts c WHERE c.id=r.contract_id;
  IF NOT public.ve_tudo(auth.uid()) AND (filial IS NULL OR filial NOT IN(SELECT public.filiais_permitidas(auth.uid()))) THEN
   SELECT cf.filial_id INTO filial FROM public.contract_filiais cf WHERE cf.contract_id=r.contract_id AND cf.filial_id IN(SELECT public.filiais_permitidas(auth.uid())) ORDER BY cf.filial_id LIMIT 1;
  END IF;
  INSERT INTO public.sgg_acoes(descricao,contract_id,filial_id,responsavel,prazo,prioridade,origem,created_by)
   VALUES(trim(_descricao),r.contract_id,filial,nullif(trim(_responsavel),''),_prazo,_prioridade,'ranking',auth.uid()) RETURNING id INTO aid;
  INSERT INTO public.sgg_ranking_execucoes(corporativa_id,ranking_id,acao_id) VALUES(corp,rid,aid);
  INSERT INTO public.sgg_ranking_eventos(ranking_id,tipo,depois) VALUES(rid,'acao_conjunta',jsonb_build_object('corporativa_id',corp,'acao_id',aid));
 END LOOP;
 RETURN corp;
END $$;
REVOKE ALL ON FUNCTION public.sgg_ranking_salvar(uuid,uuid,jsonb,integer,boolean),public.sgg_ranking_reabrir(uuid,text),public.sgg_ranking_modelo_criar(text,uuid,jsonb,uuid),public.sgg_ranking_acao_conjunta(text,uuid[],text,date,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sgg_ranking_salvar(uuid,uuid,jsonb,integer,boolean),public.sgg_ranking_reabrir(uuid,text),public.sgg_ranking_modelo_criar(text,uuid,jsonb,uuid),public.sgg_ranking_acao_conjunta(text,uuid[],text,date,text) TO authenticated;
-- Sem grants de escrita diretos: avaliações/modelos/eventos só mudam pelas RPCs auditadas.
