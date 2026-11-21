-- Isolated fixtures and every side effect roll back, including audit triggers.
BEGIN;
DO $$
DECLARE c uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); q uuid:=gen_random_uuid(); ch uuid:=gen_random_uuid(); f uuid; r record; n integer;
BEGIN
 SELECT id INTO f FROM public.filiais LIMIT 1;
 INSERT INTO public.contracts(id,cod_sap,numero_contrato,contratada,data_inicio,data_vencimento,area_cliente_qr,cliente_emails,filial_id)
 VALUES(c,'TESTE-QR-'||c,'TESTE-QR-'||c,'TESTE QR ownership',current_date,current_date+30,true,ARRAY['cliente@example.test'],f);
 INSERT INTO public.manut_veiculos(id,placa,ativo,contract_id,filial_id) VALUES(v,'TESTE-QR-'||v,true,c,f);
 INSERT INTO public.manut_qr_tokens(id,veiculo_id,ativo) VALUES(q,v,true);
 INSERT INTO public.manut_qr_verificacoes(id,qr_token_id,contract_id,email_normalizado,codigo_hash,expira_em) VALUES(ch,q,c,'cliente@example.test',repeat('a',64),now()+interval '10 minutes');
 SELECT count(*) INTO n FROM public.manut_qr_consumir_verificacao(ch,q,c,repeat('a',64)); IF n<>0 THEN RAISE EXCEPTION 'Unsent code authorized'; END IF;
 UPDATE public.manut_qr_verificacoes SET enviado_em=now() WHERE id=ch;
 SELECT count(*) INTO n FROM public.manut_qr_consumir_verificacao(ch,q,c,repeat('b',64)); IF n<>0 THEN RAISE EXCEPTION 'Incorrect code authorized'; END IF;
 SELECT count(*) INTO n FROM public.manut_qr_consumir_verificacao(ch,gen_random_uuid(),c,repeat('a',64)); IF n<>0 THEN RAISE EXCEPTION 'Wrong QR authorized'; END IF;
 SELECT count(*) INTO n FROM public.manut_qr_consumir_verificacao(ch,q,gen_random_uuid(),repeat('a',64)); IF n<>0 THEN RAISE EXCEPTION 'Wrong contract authorized'; END IF;
 UPDATE public.manut_qr_verificacoes SET expira_em=now()-interval '1 minute' WHERE id=ch;
 SELECT count(*) INTO n FROM public.manut_qr_consumir_verificacao(ch,q,c,repeat('a',64)); IF n<>0 THEN RAISE EXCEPTION 'Expired code authorized'; END IF;
 UPDATE public.manut_qr_verificacoes SET expira_em=now()+interval '10 minutes',email_normalizado='outro@example.test' WHERE id=ch;
 SELECT count(*) INTO n FROM public.manut_qr_consumir_verificacao(ch,q,c,repeat('a',64)); IF n<>0 THEN RAISE EXCEPTION 'Unregistered email authorized'; END IF;
 UPDATE public.manut_qr_verificacoes SET email_normalizado='cliente@example.test' WHERE id=ch;
 SELECT * INTO r FROM public.manut_qr_consumir_verificacao(ch,q,c,repeat('a',64)); IF r.token IS NULL THEN RAISE EXCEPTION 'Verified code rejected'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.manut_qr_sessoes WHERE verificacao_id=ch AND verificado_em IS NOT NULL AND contract_id=c AND qr_token_id=q) THEN RAISE EXCEPTION 'Missing session evidence'; END IF;
 SELECT count(*) INTO n FROM public.manut_qr_consumir_verificacao(ch,q,c,repeat('a',64)); IF n<>0 THEN RAISE EXCEPTION 'Reused code authorized'; END IF;
 IF has_function_privilege('anon','public.manut_qr_consumir_verificacao(uuid,uuid,uuid,text)','EXECUTE') OR has_function_privilege('authenticated','public.manut_qr_consumir_verificacao(uuid,uuid,uuid,text)','EXECUTE') THEN RAISE EXCEPTION 'Browser can consume proof'; END IF;
 IF has_table_privilege('anon','public.manut_qr_verificacoes','SELECT,INSERT,UPDATE,DELETE') OR has_table_privilege('authenticated','public.manut_qr_verificacoes','SELECT,INSERT,UPDATE,DELETE') THEN RAISE EXCEPTION 'Browser can access challenges'; END IF;
END $$;
ROLLBACK;