CREATE TABLE public.ctrl_revisoes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 importacao_id uuid NOT NULL REFERENCES public.ctrl_importacoes(id),
 alerta_id text NOT NULL,
 versao integer NOT NULL,
 status text NOT NULL CHECK (status IN ('pendente','em_revisao','aprovado','rejeitado')),
 responsavel text NOT NULL CHECK (length(btrim(responsavel)) BETWEEN 1 AND 200),
 justificativa text NOT NULL CHECK (length(btrim(justificativa)) BETWEEN 1 AND 5000),
 autor_id uuid NOT NULL,
 autor_nome text NOT NULL,
 registrado_em timestamptz NOT NULL DEFAULT now(),
 UNIQUE(importacao_id,alerta_id,versao)
);
GRANT SELECT ON public.ctrl_revisoes TO authenticated;
GRANT ALL ON public.ctrl_revisoes TO service_role;
ALTER TABLE public.ctrl_revisoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY ctrl_revisoes_ler ON public.ctrl_revisoes FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.ctrl_importacoes i WHERE i.id=importacao_id));
CREATE FUNCTION public.ctrl_registrar_revisao(_importacao uuid,_alerta text,_status text,_responsavel text,_justificativa text,_versao integer) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE i public.ctrl_importacoes; uid uuid:=auth.uid(); v integer; novo uuid; nome text; valido boolean;
BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
 SELECT * INTO i FROM public.ctrl_importacoes WHERE id=_importacao FOR UPDATE;
 IF i.id IS NULL OR NOT public.tem_permissao(uid,'controladoria_'||i.modulo,'ver') OR NOT public.contrato_filial_ok(uid,i.filial_id,i.contract_id) THEN RAISE EXCEPTION 'Importação indisponível'; END IF;
 IF _status IS NULL OR _status NOT IN ('pendente','em_revisao','aprovado','rejeitado') THEN RAISE EXCEPTION 'Status inválido'; END IF;
 IF NOT public.tem_permissao(uid,'controladoria_'||i.modulo,CASE WHEN _status IN ('aprovado','rejeitado') THEN 'aprovar' ELSE 'editar' END) THEN RAISE EXCEPTION 'Sem permissão para esta decisão'; END IF;
 IF _responsavel IS NULL OR length(btrim(_responsavel)) NOT BETWEEN 1 AND 200 OR _justificativa IS NULL OR length(btrim(_justificativa)) NOT BETWEEN 1 AND 5000 THEN RAISE EXCEPTION 'Informe responsável e justificativa'; END IF;
 SELECT EXISTS (
 SELECT 1 FROM jsonb_array_elements(i.workbook->'abas') a CROSS JOIN LATERAL jsonb_array_elements(a->'celulas') c
 WHERE (_alerta=(a->>'nome')||':'||(c->>'endereco') AND c->>'erro' IS NOT NULL)
 OR (_alerta='externo:'||(a->>'nome')||':'||(c->>'endereco') AND (c->>'formula') ~* '\[(\d+|[^\]]+\.xlsx?)\]')
 ) OR EXISTS (SELECT 1 FROM jsonb_array_elements(i.workbook->'abas') a WHERE _alerta='vazia:'||(a->>'nome') AND jsonb_array_length(a->'celulas')=0)
 OR (i.modulo='mensal' AND _alerta='vinculo-mensal') OR (i.modulo='mobilizacao' AND _alerta IN ('titulo-artemyn','simulacao-pessoal')) INTO valido;
 IF NOT valido THEN RAISE EXCEPTION 'Apontamento inexistente na origem'; END IF;
 SELECT coalesce(max(versao),0) INTO v FROM public.ctrl_revisoes WHERE importacao_id=_importacao AND alerta_id=_alerta;
 IF _versao IS NULL OR v<>_versao THEN RAISE EXCEPTION 'Este apontamento foi atualizado. Recarregue antes de decidir.'; END IF;
 SELECT coalesce(nullif(full_name,''),'Usuário identificado') INTO nome FROM public.profiles WHERE user_id=uid;
 INSERT INTO public.ctrl_revisoes(importacao_id,alerta_id,versao,status,responsavel,justificativa,autor_id,autor_nome) VALUES (_importacao,_alerta,v+1,_status,btrim(_responsavel),btrim(_justificativa),uid,coalesce(nome,'Usuário identificado')) RETURNING id INTO novo;
 RETURN novo;
END;
$$;
REVOKE ALL ON FUNCTION public.ctrl_registrar_revisao(uuid,text,text,text,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ctrl_registrar_revisao(uuid,text,text,text,text,integer) TO authenticated;
COMMENT ON TABLE public.ctrl_revisoes IS 'Decisões append-only sobre alertas de origem; aprovação não modifica nem certifica valores da planilha';