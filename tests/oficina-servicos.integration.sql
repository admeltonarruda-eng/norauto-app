-- Run inside BEGIN/ROLLBACK with oficina.test_gestor and oficina.test_executor set
-- to two temporary auth users. No fixture is committed and no real file is uploaded.
DO $$
DECLARE
 g uuid := current_setting('oficina.test_gestor')::uuid;
 e uuid := current_setting('oficina.test_executor')::uuid;
 o uuid; ck uuid; s uuid; outro uuid; lav uuid; f uuid; p text; m text; negado boolean; n integer;
BEGIN
 SELECT id INTO o FROM public.manut_os WHERE status IN ('aberta','em_execucao') AND 'LAV'=ANY(planos) ORDER BY numero DESC LIMIT 1;
 IF o IS NULL THEN RAISE EXCEPTION 'Test requires an open washing O.S.'; END IF;
 SELECT id INTO ck FROM public.manut_os_itens WHERE os_id=o ORDER BY ordem LIMIT 1;
 IF ck IS NULL THEN RAISE EXCEPTION 'Test requires a checklist item.'; END IF;
 PERFORM set_config('request.jwt.claim.sub',g::text,true);
 s:=public.oficina_servico_criar(o,e,'mecanico',NULL,ck,'TESTE COM ROLLBACK',NULL);
 outro:=public.oficina_servico_criar(o,g,'mecanico',NULL,ck,'TESTE COM ROLLBACK',NULL);
 PERFORM set_config('request.jwt.claim.sub',e::text,true);
 negado:=false;
 BEGIN PERFORM public.oficina_servico_acao(s,'enviar','Executado','OK','',''); EXCEPTION WHEN OTHERS THEN negado:=SQLERRM LIKE '%evidências%'; END;
 IF NOT negado THEN RAISE EXCEPTION 'Missing before/after evidence was accepted'; END IF;
 negado:=false;
 BEGIN PERFORM public.oficina_servico_acao(outro,'rascunho','Alterado','OK','',''); EXCEPTION WHEN OTHERS THEN negado:=SQLERRM LIKE '%executor%'; END;
 IF NOT negado THEN RAISE EXCEPTION 'Executor changed another account service'; END IF;
 PERFORM set_config('role','authenticated',true);
 SELECT count(*) INTO n FROM public.manut_oficina_servicos WHERE id=outro;
 IF n<>0 THEN RAISE EXCEPTION 'RLS exposed an unassigned service'; END IF;
 SELECT count(*) INTO n FROM public.manut_oficina_servicos WHERE id=s;
 IF n<>1 THEN RAISE EXCEPTION 'RLS hid the assigned service'; END IF;
 PERFORM set_config('role','none',true);
 FOREACH m IN ARRAY ARRAY['antes','depois'] LOOP
  PERFORM public.oficina_evidencia_registrar(s,e,o::text||'/fotos/oficina-'||s::text||'/r1-'||gen_random_uuid()::text||'.jpg','teste-'||m||'.jpg','image/jpeg',100,encode(sha256(convert_to(m,'UTF8')),'hex'),m,NULL,'TESTE COM ROLLBACK');
 END LOOP;
 PERFORM public.oficina_servico_acao(s,'enviar','Serviço executado','OK','Conferido','');
 IF (SELECT status FROM public.manut_oficina_servicos WHERE id=s)<>'aguardando_validacao' THEN RAISE EXCEPTION 'Complete service was not submitted'; END IF;
 negado:=false;
 BEGIN PERFORM public.oficina_evidencia_registrar(s,e,o::text||'/fotos/oficina-'||s::text||'/r1-'||gen_random_uuid()::text||'.jpg','teste.jpg','image/jpeg',100,repeat('c',64),'depois',NULL,''); EXCEPTION WHEN OTHERS THEN negado:=SQLERRM LIKE '%disponível%'; END;
 IF NOT negado THEN RAISE EXCEPTION 'Evidence changed while under validation'; END IF;
 INSERT INTO public.user_roles(user_id,role) VALUES(e,'admin') ON CONFLICT DO NOTHING;
 negado:=false;
 BEGIN PERFORM public.oficina_servico_acao(s,'validar','','','',''); EXCEPTION WHEN OTHERS THEN negado:=SQLERRM LIKE '%próprio%'; END;
 IF NOT negado THEN RAISE EXCEPTION 'Executor validated own service'; END IF;
 DELETE FROM public.user_roles WHERE user_id=e AND role='admin';
 PERFORM set_config('request.jwt.claim.sub',g::text,true);
 negado:=false;
 BEGIN PERFORM public.oficina_servico_acao(s,'devolver','','','',''); EXCEPTION WHEN OTHERS THEN negado:=SQLERRM LIKE '%motivo%'; END;
 IF NOT negado THEN RAISE EXCEPTION 'Return without reason was accepted'; END IF;
 PERFORM public.oficina_servico_acao(s,'devolver','','','','Conferir medição');
 IF (SELECT revisao FROM public.manut_oficina_servicos WHERE id=s)<>2 THEN RAISE EXCEPTION 'Return did not create revision 2'; END IF;
 PERFORM set_config('request.jwt.claim.sub',e::text,true);
 PERFORM public.oficina_servico_acao(s,'enviar','Serviço executado e revisado','OK','Conferido novamente','');
 PERFORM set_config('request.jwt.claim.sub',g::text,true);
 PERFORM public.oficina_servico_acao(s,'validar','','','','');
 IF (SELECT status FROM public.manut_oficina_servicos WHERE id=s)<>'validado' THEN RAISE EXCEPTION 'Manager validation failed'; END IF;
 negado:=false;
 BEGIN UPDATE public.manut_oficina_servicos SET execucao='Alterar' WHERE id=s; EXCEPTION WHEN OTHERS THEN negado:=SQLERRM LIKE '%imutável%'; END;
 IF NOT negado THEN RAISE EXCEPTION 'Validated service remained editable'; END IF;
 SELECT foto_id INTO f FROM public.manut_oficina_evidencias WHERE servico_id=s LIMIT 1;
 negado:=false;
 BEGIN UPDATE public.manut_os_fotos SET legenda='Alterada' WHERE id=f; EXCEPTION WHEN OTHERS THEN negado:=SQLERRM LIKE '%imutável%'; END;
 IF NOT negado THEN RAISE EXCEPTION 'Audit evidence photo remained editable'; END IF;
 SELECT jsonb_array_length(detalhes->'evidencias') INTO n FROM public.manut_oficina_historico WHERE servico_id=s AND acao='validar';
 IF n<>2 THEN RAISE EXCEPTION 'Validation snapshot lost evidence'; END IF;
 lav:=public.oficina_servico_criar(o,e,'lavador',NULL,NULL,'TESTE COM ROLLBACK',NULL);
 FOREACH p IN ARRAY ARRAY['frente','lateral_esquerda','lateral_direita','traseira','chassi','painel','interna'] LOOP
  FOREACH m IN ARRAY ARRAY['antes','depois'] LOOP
   CONTINUE WHEN p='interna' AND m='depois';
   PERFORM public.oficina_evidencia_registrar(lav,e,o::text||'/fotos/oficina-'||lav::text||'/r1-'||gen_random_uuid()::text||'.jpg','teste.jpg','image/jpeg',100,encode(sha256(convert_to(p||m,'UTF8')),'hex'),m,p,'TESTE COM ROLLBACK');
  END LOOP;
 END LOOP;
 PERFORM set_config('request.jwt.claim.sub',e::text,true);
 negado:=false;
 BEGIN PERFORM public.oficina_servico_acao(lav,'enviar','Lavagem realizada','OK','',''); EXCEPTION WHEN OTHERS THEN negado:=SQLERRM LIKE '%evidências%'; END;
 IF NOT negado THEN RAISE EXCEPTION 'Washing was submitted with only 13 photos'; END IF;
 PERFORM public.oficina_evidencia_registrar(lav,e,o::text||'/fotos/oficina-'||lav::text||'/r1-'||gen_random_uuid()::text||'.jpg','teste.jpg','image/jpeg',100,encode(sha256(convert_to('internadepois','UTF8')),'hex'),'depois','interna','TESTE COM ROLLBACK');
 PERFORM public.oficina_servico_acao(lav,'enviar','Lavagem realizada','OK','','');
 IF (SELECT status FROM public.manut_oficina_servicos WHERE id=lav)<>'aguardando_validacao' THEN RAISE EXCEPTION 'Washing with 14 photos was not submitted'; END IF;
 PERFORM set_config('request.jwt.claim.sub',g::text,true);
 negado:=false;
 BEGIN PERFORM public.oficina_assinatura_solicitar(outro,'mecanico'); EXCEPTION WHEN OTHERS THEN negado:=SQLERRM LIKE '%não previsto%'; END;
 IF NOT negado THEN RAISE EXCEPTION 'Preventive accepted a new mechanic signature role'; END IF;
 UPDATE public.manut_os SET status='cancelada' WHERE id=o;
 negado:=false;
 BEGIN UPDATE public.manut_oficina_servicos SET execucao='Alterar' WHERE id=outro; EXCEPTION WHEN OTHERS THEN negado:=SQLERRM LIKE '%O.S. encerrada%'; END;
 IF NOT negado THEN RAISE EXCEPTION 'Closed O.S. service remained editable'; END IF;
END $$;