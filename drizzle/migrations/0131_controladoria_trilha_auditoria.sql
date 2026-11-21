CREATE TABLE public.ctrl_auditoria (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 importacao_id uuid NOT NULL,
 modulo text NOT NULL,
 contract_id uuid NOT NULL,
 filial_id uuid NOT NULL,
 nome_arquivo text NOT NULL,
 entidade text NOT NULL CHECK(entidade IN ('importacao','revisao')),
 registro_id uuid NOT NULL,
 acao text NOT NULL,
 alerta_id text,
 autor_id uuid,
 autor_nome text,
 ocorreu_em timestamptz NOT NULL,
 registrado_em timestamptz NOT NULL DEFAULT now(),
 historico_recuperado boolean NOT NULL DEFAULT false,
 antes jsonb,
 depois jsonb
);
GRANT SELECT ON public.ctrl_auditoria TO authenticated;
GRANT ALL ON public.ctrl_auditoria TO service_role;
ALTER TABLE public.ctrl_auditoria ENABLE ROW LEVEL SECURITY;
CREATE POLICY ctrl_auditoria_ler ON public.ctrl_auditoria FOR SELECT TO authenticated USING (
 public.tem_permissao(auth.uid(),'controladoria_'||modulo,'ver') AND public.contrato_filial_ok(auth.uid(),filial_id,contract_id)
);
CREATE INDEX ctrl_auditoria_importacao ON public.ctrl_auditoria(importacao_id,ocorreu_em DESC,id);
CREATE FUNCTION public.ctrl_auditoria_resumo(_linha jsonb,_entidade text) RETURNS jsonb LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path=public AS $$
 SELECT CASE WHEN _linha IS NULL THEN NULL WHEN _entidade='importacao' THEN jsonb_build_object('nome_arquivo',_linha->'nome_arquivo','ano',_linha->'ano','contract_id',_linha->'contract_id','filial_id',_linha->'filial_id','modulo',_linha->'modulo','arquivo_hash',_linha->'arquivo_hash','mapeamento',_linha->'mapeamento','observacoes',_linha->'observacoes','workbook_resumo_hash',md5((_linha->'workbook')::text)) ELSE jsonb_build_object('alerta_id',_linha->'alerta_id','status',_linha->'status','responsavel',_linha->'responsavel','justificativa',_linha->'justificativa','versao',_linha->'versao') END;
$$;
REVOKE ALL ON FUNCTION public.ctrl_auditoria_resumo(jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ctrl_auditoria_resumo(jsonb,text) TO service_role;
CREATE FUNCTION public.ctrl_auditoria_registrar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE anterior jsonb; posterior jsonb; linha jsonb; i public.ctrl_importacoes; uid uuid:=auth.uid(); nome text; acao_evento text; entidade_evento text:=TG_ARGV[0];
BEGIN
 IF TG_OP<>'INSERT' THEN anterior:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN posterior:=to_jsonb(NEW); END IF;
 linha:=coalesce(posterior,anterior);
 IF entidade_evento='importacao' THEN i:=jsonb_populate_record(NULL::public.ctrl_importacoes,linha);
 ELSE SELECT * INTO i FROM public.ctrl_importacoes WHERE id=(linha->>'importacao_id')::uuid; END IF;
 IF i.id IS NULL THEN RAISE EXCEPTION 'Origem de auditoria indisponível'; END IF;
 IF uid IS NULL AND TG_OP='INSERT' AND entidade_evento='importacao' THEN uid:=(linha->>'importado_por')::uuid; END IF;
 IF uid IS NOT NULL THEN SELECT full_name INTO nome FROM public.profiles WHERE id=uid; END IF;
 acao_evento:=CASE WHEN TG_OP='UPDATE' THEN 'alterado' WHEN TG_OP='DELETE' THEN 'excluido' WHEN entidade_evento='importacao' THEN 'importado' ELSE linha->>'status' END;
 INSERT INTO public.ctrl_auditoria(importacao_id,modulo,contract_id,filial_id,nome_arquivo,entidade,registro_id,acao,alerta_id,autor_id,autor_nome,ocorreu_em,antes,depois)
 VALUES(i.id,i.modulo,i.contract_id,i.filial_id,i.nome_arquivo,entidade_evento,(linha->>'id')::uuid,acao_evento,CASE WHEN entidade_evento='revisao' THEN linha->>'alerta_id' END,uid,nome,now(),public.ctrl_auditoria_resumo(anterior,entidade_evento),public.ctrl_auditoria_resumo(posterior,entidade_evento));
 RETURN coalesce(NEW,OLD);
END;
$$;
REVOKE ALL ON FUNCTION public.ctrl_auditoria_registrar() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ctrl_auditoria_registrar() TO service_role;
CREATE TRIGGER ctrl_importacoes_auditar AFTER INSERT OR UPDATE OR DELETE ON public.ctrl_importacoes FOR EACH ROW EXECUTE FUNCTION public.ctrl_auditoria_registrar('importacao');
CREATE TRIGGER ctrl_revisoes_auditar AFTER INSERT OR UPDATE OR DELETE ON public.ctrl_revisoes FOR EACH ROW EXECUTE FUNCTION public.ctrl_auditoria_registrar('revisao');
INSERT INTO public.ctrl_auditoria(importacao_id,modulo,contract_id,filial_id,nome_arquivo,entidade,registro_id,acao,autor_id,ocorreu_em,historico_recuperado,depois)
 SELECT i.id,i.modulo,i.contract_id,i.filial_id,i.nome_arquivo,'importacao',i.id,'importado',i.importado_por,i.importado_em,true,public.ctrl_auditoria_resumo(to_jsonb(i),'importacao') FROM public.ctrl_importacoes i;
INSERT INTO public.ctrl_auditoria(importacao_id,modulo,contract_id,filial_id,nome_arquivo,entidade,registro_id,acao,alerta_id,autor_id,autor_nome,ocorreu_em,historico_recuperado,depois)
 SELECT i.id,i.modulo,i.contract_id,i.filial_id,i.nome_arquivo,'revisao',r.id,r.status,r.alerta_id,r.autor_id,r.autor_nome,r.registrado_em,true,public.ctrl_auditoria_resumo(to_jsonb(r),'revisao') FROM public.ctrl_revisoes r JOIN public.ctrl_importacoes i ON i.id=r.importacao_id;
COMMENT ON TABLE public.ctrl_auditoria IS 'Trilha de Controladoria gerada por triggers; histórico recuperado não presume alterações ou autores desconhecidos; não armazena arquivo original ou células completas';