-- SOMENTE banco isolado com migrations aplicadas. Não executado automaticamente.
-- Preparar usuários de teste existentes via SET LOCAL telemetria.test_operador,
-- telemetria.test_sem_papel e telemetria.test_outra_filial (UUIDs).
-- Operador deve ser fiscal/analista/gestor sem ve_tudo, com filial ativa acessível.
-- Outra conta operacional deve ter filial disjunta. Executar como owner em transação.
BEGIN;
DO $$
DECLARE
 u uuid := current_setting('telemetria.test_operador')::uuid;
 sem uuid := current_setting('telemetria.test_sem_papel')::uuid;
 outro uuid := current_setting('telemetria.test_outra_filial')::uuid;
 f uuid; a uuid; o uuid := gen_random_uuid(); h uuid; negado boolean; qtd integer;
BEGIN
 IF NOT public.telemetria_pode_ver(u) OR public.telemetria_pode_ver(sem)
    OR NOT public.telemetria_pode_ver(outro) THEN
   RAISE EXCEPTION 'Fixtures de papéis inválidas';
 END IF;
 PERFORM set_config('request.jwt.claim.sub', u::text, true);
 SELECT id INTO f FROM public.filiais WHERE public.filial_visivel(u,id)
   AND id IN (SELECT public.filiais_permitidas(u)) LIMIT 1;
 SELECT id INTO a FROM public.telemetria_alertas WHERE ativo LIMIT 1;
 IF f IS NULL OR a IS NULL THEN
   RAISE EXCEPTION 'Fixtures de filial/alerta inválidas';
 END IF;
 PERFORM set_config('request.jwt.claim.sub',outro::text,true);
 IF public.filial_visivel(outro,f) OR f IN (SELECT public.filiais_permitidas(outro)) THEN
   RAISE EXCEPTION 'Outra conta deve ter filiais disjuntas';
 END IF;
 PERFORM set_config('request.jwt.claim.sub',u::text,true);
 PERFORM set_config('role','authenticated',true);
 INSERT INTO public.telemetria_ocorrencias(id,alerta_id,filial_id,placa,motorista,ocorrido_em,origem,externo_id,responsavel,prazo_em)
 VALUES(o,a,f,'TST0A00','Motorista sintético',now(),'api','teste:'||o,'Supervisor',now()+interval '1 day');
 -- Equivalente SQL do upsert ignoreDuplicates do importador: não requer UPDATE.
 INSERT INTO public.telemetria_ocorrencias(id,alerta_id,filial_id,placa,motorista,ocorrido_em,origem,externo_id)
 VALUES(gen_random_uuid(),a,f,'TST0A00','Motorista sintético',now(),'api','teste:'||o)
 ON CONFLICT(externo_id) DO NOTHING;
 SELECT count(*) INTO qtd FROM public.telemetria_ocorrencias WHERE externo_id='teste:'||o;
 IF qtd <> 1 THEN RAISE EXCEPTION 'Deduplicação falhou'; END IF;
 negado:=false;
 BEGIN UPDATE public.telemetria_ocorrencias SET status='concluida' WHERE id=o;
 EXCEPTION WHEN insufficient_privilege THEN negado:=true; END;
 IF NOT negado THEN RAISE EXCEPTION 'UPDATE direto permitido'; END IF;
 negado:=false;
 BEGIN INSERT INTO public.telemetria_tratativas(ocorrencia_id,medida,descricao,status_apos)
 VALUES(o,'Orientação','Teste direto','concluida');
 EXCEPTION WHEN insufficient_privilege THEN negado:=true; END;
 IF NOT negado THEN RAISE EXCEPTION 'Histórico direto permitido'; END IF;
 negado:=false;
 BEGIN INSERT INTO public.telemetria_ocorrencias(alerta_id,filial_id,placa,motorista,ocorrido_em,status)
 VALUES(a,f,'TST0A00','Motorista sintético',now(),'concluida');
 EXCEPTION WHEN insufficient_privilege THEN negado:=true; END;
 IF NOT negado THEN RAISE EXCEPTION 'Criação encerrada permitida'; END IF;
 negado:=false;
 BEGIN PERFORM public.telemetria_registrar_tratativa(o,NULL,'Descrição válida','concluida','Supervisor',NULL);
 EXCEPTION WHEN OTHERS THEN negado:=SQLERRM LIKE '%Informe medida%'; END;
 IF NOT negado THEN RAISE EXCEPTION 'Medida NULL aceita'; END IF;
 negado:=false;
 BEGIN PERFORM public.telemetria_registrar_tratativa(o,'Orientação','Descrição válida',NULL,'Supervisor',NULL);
 EXCEPTION WHEN OTHERS THEN negado:=SQLERRM LIKE '%Situação inválida%'; END;
 IF NOT negado THEN RAISE EXCEPTION 'Status NULL aceito'; END IF;
 negado:=false;
 BEGIN PERFORM public.telemetria_registrar_tratativa(o,'Orientação','Descrição válida','em_tratativa','Supervisor',NULL);
 EXCEPTION WHEN OTHERS THEN negado:=SQLERRM LIKE '%Informe prazo%'; END;
 IF NOT negado THEN RAISE EXCEPTION 'Tratativa aberta sem prazo aceita'; END IF;
 SELECT count(*) INTO qtd FROM public.telemetria_tratativas WHERE ocorrencia_id=o;
 IF qtd<>0 THEN RAISE EXCEPTION 'Falha deixou histórico parcial'; END IF;
 PERFORM set_config('request.jwt.claim.sub',outro::text,true);
 negado:=false;
 BEGIN PERFORM public.telemetria_registrar_tratativa(o,'Orientação','Descrição válida','concluida','Supervisor',NULL);
 EXCEPTION WHEN insufficient_privilege THEN negado:=true; END;
 IF NOT negado THEN RAISE EXCEPTION 'Filial alheia permitida'; END IF;
 PERFORM set_config('request.jwt.claim.sub',sem::text,true);
 SELECT count(*) INTO qtd FROM public.telemetria_ocorrencias WHERE id=o;
 IF qtd<>0 THEN RAISE EXCEPTION 'Conta sem papel leu ocorrência'; END IF;
 negado:=false;
 BEGIN PERFORM public.telemetria_registrar_tratativa(o,'Orientação','Descrição válida','concluida','Supervisor',NULL);
 EXCEPTION WHEN insufficient_privilege THEN negado:=true; END;
 IF NOT negado THEN RAISE EXCEPTION 'Tratativa sem papel permitida'; END IF;
 PERFORM set_config('request.jwt.claim.sub',u::text,true);
 h:=public.telemetria_registrar_tratativa(o,'Orientação','Descrição válida','concluida','Supervisor',NULL);
 IF NOT EXISTS(SELECT 1 FROM public.telemetria_tratativas WHERE id=h AND autor=u)
    OR NOT EXISTS(SELECT 1 FROM public.telemetria_ocorrencias WHERE id=o AND status='concluida') THEN
   RAISE EXCEPTION 'RPC não gravou estado e histórico juntos';
 END IF;
 negado:=false;
 BEGIN PERFORM public.telemetria_registrar_tratativa(o,'Orientação','Descrição válida','em_tratativa','Supervisor',now());
 EXCEPTION WHEN OTHERS THEN negado:=SQLERRM LIKE '%encerrada%'; END;
 IF NOT negado THEN RAISE EXCEPTION 'Encerrada foi reaberta'; END IF;
 PERFORM set_config('role','none',true);
 IF has_function_privilege('anon','public.telemetria_registrar_tratativa(uuid,text,text,text,text,timestamptz)','EXECUTE') THEN
   RAISE EXCEPTION 'Anon executa RPC';
 END IF;
 PERFORM set_config('request.jwt.claim.sub','',true);
 PERFORM set_config('role','anon',true);
 negado:=false;
 BEGIN SELECT count(*) INTO qtd FROM public.telemetria_ocorrencias WHERE id=o;
 EXCEPTION WHEN insufficient_privilege THEN negado:=true; END;
 IF NOT negado AND qtd<>0 THEN RAISE EXCEPTION 'Anon leu ocorrência'; END IF;
 PERFORM set_config('role','none',true);
END $$;
ROLLBACK;
