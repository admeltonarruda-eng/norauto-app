CREATE TABLE public.ctrl_auditoria_selos (
 auditoria_id uuid PRIMARY KEY,
 importacao_id uuid NOT NULL,
 modulo text NOT NULL,
 contract_id uuid NOT NULL,
 filial_id uuid NOT NULL,
 conteudo_hash text NOT NULL CHECK(conteudo_hash ~ '^[a-f0-9]{64}$'),
 selado_em timestamptz NOT NULL DEFAULT now(),
 base_anterior boolean NOT NULL DEFAULT false
);
GRANT SELECT ON public.ctrl_auditoria_selos TO authenticated;
GRANT SELECT,INSERT ON public.ctrl_auditoria_selos TO service_role;
ALTER TABLE public.ctrl_auditoria_selos ENABLE ROW LEVEL SECURITY;
CREATE POLICY ctrl_selos_ler ON public.ctrl_auditoria_selos FOR SELECT TO authenticated USING(public.tem_permissao(auth.uid(),'controladoria_'||modulo,'ver') AND public.contrato_filial_ok(auth.uid(),filial_id,contract_id));
CREATE INDEX ctrl_selos_importacao ON public.ctrl_auditoria_selos(importacao_id,auditoria_id);
INSERT INTO public.ctrl_auditoria_selos(auditoria_id,importacao_id,modulo,contract_id,filial_id,conteudo_hash,base_anterior)
 SELECT id,importacao_id,modulo,contract_id,filial_id,encode(sha256(convert_to(to_jsonb(a)::text,'UTF8')),'hex'),true FROM public.ctrl_auditoria a;
CREATE FUNCTION public.ctrl_auditoria_impedir_mutacao() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
BEGIN
 RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Trilha de auditoria imutável: alteração, exclusão e esvaziamento não são permitidos';
END;
$$;
REVOKE ALL ON FUNCTION public.ctrl_auditoria_impedir_mutacao() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ctrl_auditoria_impedir_mutacao() TO service_role;
CREATE TRIGGER ctrl_auditoria_imutavel BEFORE UPDATE OR DELETE ON public.ctrl_auditoria FOR EACH ROW EXECUTE FUNCTION public.ctrl_auditoria_impedir_mutacao();
CREATE TRIGGER ctrl_auditoria_nao_esvaziar BEFORE TRUNCATE ON public.ctrl_auditoria FOR EACH STATEMENT EXECUTE FUNCTION public.ctrl_auditoria_impedir_mutacao();
CREATE TRIGGER ctrl_selos_imutaveis BEFORE UPDATE OR DELETE ON public.ctrl_auditoria_selos FOR EACH ROW EXECUTE FUNCTION public.ctrl_auditoria_impedir_mutacao();
CREATE TRIGGER ctrl_selos_nao_esvaziar BEFORE TRUNCATE ON public.ctrl_auditoria_selos FOR EACH STATEMENT EXECUTE FUNCTION public.ctrl_auditoria_impedir_mutacao();
CREATE FUNCTION public.ctrl_auditoria_selar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 INSERT INTO public.ctrl_auditoria_selos(auditoria_id,importacao_id,modulo,contract_id,filial_id,conteudo_hash)
 VALUES(NEW.id,NEW.importacao_id,NEW.modulo,NEW.contract_id,NEW.filial_id,encode(sha256(convert_to(to_jsonb(NEW)::text,'UTF8')),'hex'));
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.ctrl_auditoria_selar() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ctrl_auditoria_selar() TO service_role;
CREATE TRIGGER ctrl_auditoria_selar AFTER INSERT ON public.ctrl_auditoria FOR EACH ROW EXECUTE FUNCTION public.ctrl_auditoria_selar();
CREATE FUNCTION public.ctrl_selos_apenas_trigger() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
BEGIN
 IF pg_trigger_depth()<2 THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Comprovantes de auditoria são gerados apenas com o evento original'; END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.ctrl_selos_apenas_trigger() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ctrl_selos_apenas_trigger() TO service_role;
CREATE TRIGGER ctrl_selos_origem BEFORE INSERT ON public.ctrl_auditoria_selos FOR EACH ROW EXECUTE FUNCTION public.ctrl_selos_apenas_trigger();
CREATE FUNCTION public.ctrl_consultar_integridade(_importacao uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public AS $$
DECLARE resultado jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT(EXISTS(SELECT 1 FROM public.ctrl_importacoes WHERE id=_importacao) OR EXISTS(SELECT 1 FROM public.ctrl_auditoria_selos WHERE importacao_id=_importacao)) THEN RAISE EXCEPTION 'Histórico indisponível ou sem permissão'; END IF;
 WITH a AS (SELECT * FROM public.ctrl_auditoria WHERE importacao_id=_importacao),
 s AS (SELECT * FROM public.ctrl_auditoria_selos WHERE importacao_id=_importacao),
 r AS (SELECT *,lag(versao,1,0) OVER(PARTITION BY alerta_id ORDER BY versao) AS anterior FROM public.ctrl_revisoes WHERE importacao_id=_importacao),
 problemas AS (
 SELECT 'evento_sem_selo'::text codigo,a.id::text registro,'critico'::text nivel FROM a LEFT JOIN s ON s.auditoria_id=a.id WHERE s.auditoria_id IS NULL
 UNION ALL SELECT 'conteudo_divergente',a.id::text,'critico' FROM a JOIN s ON s.auditoria_id=a.id WHERE s.conteudo_hash<>encode(sha256(convert_to(to_jsonb(a)::text,'UTF8')),'hex')
 UNION ALL SELECT 'evento_ausente',s.auditoria_id::text,'critico' FROM s LEFT JOIN a ON a.id=s.auditoria_id WHERE a.id IS NULL
 UNION ALL SELECT 'importacao_sem_evento',i.id::text,'critico' FROM public.ctrl_importacoes i WHERE i.id=_importacao AND NOT EXISTS(SELECT 1 FROM a WHERE entidade='importacao' AND acao='importado' AND registro_id=i.id)
 UNION ALL SELECT 'revisao_sem_evento',r.id::text,'critico' FROM r WHERE NOT EXISTS(SELECT 1 FROM a WHERE entidade='revisao' AND registro_id=r.id AND acao=r.status)
 UNION ALL SELECT 'revisao_divergente',r.id::text,'critico' FROM r JOIN a ON a.registro_id=r.id AND a.entidade='revisao' AND a.acao=r.status WHERE a.depois IS DISTINCT FROM jsonb_build_object('alerta_id',r.alerta_id,'status',r.status,'responsavel',r.responsavel,'justificativa',r.justificativa,'versao',r.versao)
 UNION ALL SELECT 'lacuna_versao',r.alerta_id||' · versão '||r.versao,'critico' FROM r WHERE r.versao<>r.anterior+1
 UNION ALL SELECT 'origem_incompleta',a.id::text,'aviso' FROM a WHERE a.historico_recuperado AND a.autor_id IS NULL
 UNION ALL SELECT 'acao_desconhecida',a.id::text,'aviso' FROM a WHERE a.acao NOT IN ('importado','alterado','excluido','pendente','em_revisao','aprovado','rejeitado','exportado')
 UNION ALL SELECT 'protecao_desativada',e.nome,'critico' FROM (VALUES ('ctrl_auditoria_imutavel'),('ctrl_auditoria_nao_esvaziar'),('ctrl_auditoria_selar'),('ctrl_selos_imutaveis'),('ctrl_selos_nao_esvaziar'),('ctrl_selos_origem'),('ctrl_importacoes_auditar'),('ctrl_revisoes_auditar')) e(nome) WHERE NOT EXISTS(SELECT 1 FROM pg_trigger t WHERE t.tgname=e.nome AND t.tgrelid IN ('public.ctrl_auditoria'::regclass,'public.ctrl_auditoria_selos'::regclass,'public.ctrl_importacoes'::regclass,'public.ctrl_revisoes'::regclass) AND t.tgenabled IN ('O','A'))
 UNION ALL SELECT 'protecao_desativada','RLS · '||c.relname,'critico' FROM pg_class c WHERE c.oid IN ('public.ctrl_auditoria'::regclass,'public.ctrl_auditoria_selos'::regclass) AND NOT c.relrowsecurity
 )
 SELECT jsonb_build_object('verificadoEm',now(),'eventos',(SELECT count(*) FROM a),'selos',(SELECT count(*) FROM s),'baseAnterior',(SELECT count(*) FROM s WHERE base_anterior),'inicioProtecao',(SELECT min(selado_em) FROM s),'problemas',coalesce((SELECT jsonb_agg(jsonb_build_object('codigo',codigo,'registro',registro,'nivel',nivel) ORDER BY nivel,codigo,registro) FROM problemas),'[]'::jsonb)) INTO resultado;
 RETURN resultado;
END;
$$;
REVOKE ALL ON FUNCTION public.ctrl_consultar_integridade(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ctrl_consultar_integridade(uuid) TO authenticated,service_role;
COMMENT ON TABLE public.ctrl_auditoria_selos IS 'SHA-256 independente de cada evento completo; base_anterior registra linha de base atual, não certifica integridade anterior; sem FK para detectar eventos removidos';