-- Privileged database verification: every temporary write is rolled back.
-- No audit events or seals are deleted, and no protection is disabled.
DO $$
DECLARE origem public.ctrl_auditoria; evento uuid:=gen_random_uuid(); hash text; checks integer:=0;
BEGIN
 SELECT * INTO origem FROM public.ctrl_auditoria ORDER BY id LIMIT 1;
 IF origem.id IS NULL THEN RAISE EXCEPTION 'Teste precisa de uma importação auditada existente'; END IF;
 BEGIN
  INSERT INTO public.ctrl_auditoria(id,importacao_id,modulo,contract_id,filial_id,nome_arquivo,entidade,registro_id,acao,autor_id,autor_nome,ocorreu_em,antes,depois)
  VALUES(evento,origem.importacao_id,origem.modulo,origem.contract_id,origem.filial_id,'TESTE-INTEGRIDADE-TRANSACAO.xlsx','importacao',origem.registro_id,'alterado',NULL,NULL,now(),NULL,'{"teste":true}'::jsonb);
  SELECT conteudo_hash INTO hash FROM public.ctrl_auditoria_selos WHERE auditoria_id=evento;
  IF hash IS NULL OR hash<>(SELECT encode(sha256(convert_to(to_jsonb(a)::text,'UTF8')),'hex') FROM public.ctrl_auditoria a WHERE a.id=evento) THEN RAISE EXCEPTION 'Selo não corresponde ao evento'; END IF;
  checks:=checks+1;
  BEGIN
   UPDATE public.ctrl_auditoria SET autor_nome='Adulteração temporária' WHERE id=evento;
   RAISE EXCEPTION 'Alteração de auditoria foi indevidamente permitida';
  EXCEPTION WHEN SQLSTATE '55000' THEN checks:=checks+1;
  END;
  BEGIN
   DELETE FROM public.ctrl_auditoria WHERE id=evento;
   RAISE EXCEPTION 'Exclusão de auditoria foi indevidamente permitida';
  EXCEPTION WHEN SQLSTATE '55000' THEN checks:=checks+1;
  END;
  BEGIN
   UPDATE public.ctrl_auditoria_selos SET conteudo_hash=repeat('0',64) WHERE auditoria_id=evento;
   RAISE EXCEPTION 'Alteração de selo foi indevidamente permitida';
  EXCEPTION WHEN SQLSTATE '55000' THEN checks:=checks+1;
  END;
  BEGIN
   DELETE FROM public.ctrl_auditoria_selos WHERE auditoria_id=evento;
   RAISE EXCEPTION 'Exclusão de selo foi indevidamente permitida';
  EXCEPTION WHEN SQLSTATE '55000' THEN checks:=checks+1;
  END;
  BEGIN
   INSERT INTO public.ctrl_auditoria_selos(auditoria_id,importacao_id,modulo,contract_id,filial_id,conteudo_hash)
   VALUES(gen_random_uuid(),origem.importacao_id,origem.modulo,origem.contract_id,origem.filial_id,repeat('0',64));
   RAISE EXCEPTION 'Selo sem evento foi indevidamente permitido';
  EXCEPTION WHEN SQLSTATE '55000' THEN checks:=checks+1;
  END;
  IF checks<>6 THEN RAISE EXCEPTION 'Quantidade incorreta de verificações: %',checks; END IF;
  RAISE EXCEPTION USING ERRCODE='P0099',MESSAGE='Rollback intencional dos dados temporários';
 EXCEPTION WHEN SQLSTATE 'P0099' THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM public.ctrl_auditoria WHERE id=evento) OR EXISTS(SELECT 1 FROM public.ctrl_auditoria_selos WHERE auditoria_id=evento) THEN RAISE EXCEPTION 'Dados temporários não foram revertidos'; END IF;
 IF (SELECT count(*) FROM pg_trigger WHERE tgname IN ('ctrl_auditoria_nao_esvaziar','ctrl_selos_nao_esvaziar') AND tgenabled IN ('O','A'))<>2 THEN RAISE EXCEPTION 'Proteção contra esvaziamento indisponível'; END IF;
 RAISE NOTICE '8 verificações de proteção/integridade aprovadas; nenhuma escrita de teste persistiu';
END;
$$;