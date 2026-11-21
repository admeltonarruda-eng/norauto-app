CREATE OR REPLACE FUNCTION public.ctrl_auditoria_registrar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE anterior jsonb; posterior jsonb; linha jsonb; i public.ctrl_importacoes; uid uuid:=auth.uid(); nome text; acao_evento text; entidade_evento text:=TG_ARGV[0];
BEGIN
 IF TG_OP<>'INSERT' THEN anterior:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN posterior:=to_jsonb(NEW); END IF;
 linha:=coalesce(posterior,anterior);
 IF entidade_evento='importacao' THEN i:=jsonb_populate_record(NULL::public.ctrl_importacoes,linha);
 ELSE
 SELECT * INTO i FROM public.ctrl_importacoes WHERE id=(linha->>'importacao_id')::uuid;
 IF TG_OP='INSERT' THEN SELECT to_jsonb(r) INTO anterior FROM public.ctrl_revisoes r WHERE r.importacao_id=i.id AND r.alerta_id=linha->>'alerta_id' AND r.versao<(linha->>'versao')::integer ORDER BY r.versao DESC LIMIT 1; END IF;
 END IF;
 IF i.id IS NULL THEN RAISE EXCEPTION 'Origem de auditoria indisponível'; END IF;
 IF uid IS NULL AND TG_OP='INSERT' AND entidade_evento='importacao' THEN uid:=(linha->>'importado_por')::uuid; END IF;
 IF uid IS NOT NULL THEN SELECT full_name INTO nome FROM public.profiles WHERE id=uid; END IF;
 acao_evento:=CASE WHEN TG_OP='UPDATE' THEN 'alterado' WHEN TG_OP='DELETE' THEN 'excluido' WHEN entidade_evento='importacao' THEN 'importado' ELSE linha->>'status' END;
 INSERT INTO public.ctrl_auditoria(importacao_id,modulo,contract_id,filial_id,nome_arquivo,entidade,registro_id,acao,alerta_id,autor_id,autor_nome,ocorreu_em,antes,depois)
 VALUES(i.id,i.modulo,i.contract_id,i.filial_id,i.nome_arquivo,entidade_evento,(linha->>'id')::uuid,acao_evento,CASE WHEN entidade_evento='revisao' THEN linha->>'alerta_id' END,uid,nome,now(),public.ctrl_auditoria_resumo(anterior,entidade_evento),public.ctrl_auditoria_resumo(posterior,entidade_evento));
 RETURN coalesce(NEW,OLD);
END;
$$;