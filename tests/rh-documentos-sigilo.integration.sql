-- Prefix with SELECT set_config('rh.teste.usuario', '<temporary agent-test user UUID>', true);
-- Disposable account only; all fixtures and account changes roll back.
DO $$
DECLARE u uuid:=nullif(current_setting('rh.teste.usuario',true),'')::uuid;
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); da uuid:=gen_random_uuid(); db uuid:=gen_random_uuid(); falso uuid:=gen_random_uuid();
 filial_a uuid; filial_b uuid; n integer; checks integer:=0; papel public.app_role; pa text; pb text;
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=u AND email LIKE 'agent-test+%') THEN RAISE EXCEPTION 'Conta temporária de teste obrigatória'; END IF;
 SELECT id INTO filial_a FROM public.filiais WHERE NOT is_matriz AND ativo ORDER BY id LIMIT 1;
 SELECT id INTO filial_b FROM public.filiais WHERE NOT is_matriz AND ativo AND id<>filial_a ORDER BY id LIMIT 1;
 IF filial_a IS NULL OR filial_b IS NULL THEN RAISE EXCEPTION 'Duas filiais necessárias'; END IF;
 pa:='colaborador/'||a||'/teste.pdf'; pb:='colaborador/'||b||'/teste.pdf';
 BEGIN
  DELETE FROM public.user_roles WHERE user_id=u;
  DELETE FROM public.filial_acessos WHERE user_id=u;
  INSERT INTO public.filial_acessos(user_id,filial_id) VALUES(u,filial_a);
  UPDATE public.profiles SET filial_ativa=NULL WHERE id=u;
  INSERT INTO public.permissoes_usuario(user_id,modulo,ver,editar,excluir,aprovar) VALUES(u,'sgg',true,false,false,false)
   ON CONFLICT(user_id,modulo) DO UPDATE SET ver=true,editar=false,excluir=false,aprovar=false;
  INSERT INTO public.sgg_colaboradores(id,nome,filial_id,foto_path)
   VALUES(a,'TESTE-RH-DOCUMENTO-A',filial_a,'fotos/'||a||'/teste.jpg'),(b,'TESTE-RH-DOCUMENTO-B',filial_b,'fotos/'||b||'/teste.jpg');
  INSERT INTO public.sgg_documentos(id,escopo,tipo,colaborador_id,filial_id,arquivo_path)
   VALUES(da,'colaborador','outro',a,filial_a,pa),(db,'colaborador','outro',b,filial_b,pb),(falso,'colaborador','outro',b,filial_a,pb||'.forjado');
  INSERT INTO public.sgg_documentos(escopo,tipo,filial_id,arquivo_path) VALUES
   ('empresa','outro',filial_a,'empresa/empresa/TESTE-RH-DUPLO.pdf'),
   ('empresa','outro',filial_b,'empresa/empresa/TESTE-RH-DUPLO.pdf');
  FOREACH papel IN ARRAY ARRAY['analista','gestor','fiscal']::public.app_role[] LOOP
   DELETE FROM public.user_roles WHERE user_id=u;
   INSERT INTO public.user_roles(user_id,role) VALUES(u,papel);
   PERFORM set_config('request.jwt.claim.sub',u::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
   EXECUTE 'SET LOCAL ROLE authenticated';
   SELECT count(*) INTO n FROM public.sgg_documentos WHERE id IN(da,db,falso);
   IF n<>1 OR NOT EXISTS(SELECT 1 FROM public.sgg_documentos WHERE id=da) THEN RAISE EXCEPTION 'Documento de outra filial/filial forjada vazou'; END IF;
   checks:=checks+1;
   IF NOT public.rh_sgg_arquivo_ler(pa) OR public.rh_sgg_arquivo_ler(pb) OR public.rh_sgg_arquivo_ler(pb||'.forjado') OR public.rh_sgg_arquivo_ler('colaborador/'||a||'/orfao.pdf') THEN RAISE EXCEPTION 'Endereço conhecido concedeu acesso indevido'; END IF;
   checks:=checks+1;
   IF NOT public.rh_sgg_arquivo_ler('fotos/'||a||'/teste.jpg') OR public.rh_sgg_arquivo_ler('fotos/'||b||'/teste.jpg') THEN RAISE EXCEPTION 'Foto não isolada'; END IF;
   checks:=checks+1;
   UPDATE public.sgg_documentos SET observacoes='indevido' WHERE id=da;
   GET DIAGNOSTICS n=ROW_COUNT;
   IF n<>0 THEN RAISE EXCEPTION 'Consulta ganhou edição'; END IF;
   DELETE FROM public.sgg_documentos WHERE id=da;
   GET DIAGNOSTICS n=ROW_COUNT;
   IF n<>0 THEN RAISE EXCEPTION 'Consulta ganhou exclusão'; END IF;
   checks:=checks+1;
   IF public.rh_sgg_arquivo_enviar(pa) THEN RAISE EXCEPTION 'Consulta ganhou envio'; END IF;
   checks:=checks+1;
   EXECUTE 'RESET ROLE';
  END LOOP;
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF public.rh_sgg_arquivo_ler('empresa/empresa/TESTE-RH-DUPLO.pdf') THEN RAISE EXCEPTION 'Vínculo visível liberou arquivo compartilhado com outra filial'; END IF;
  checks:=checks+1;
  EXECUTE 'RESET ROLE';
  UPDATE public.permissoes_usuario SET editar=true WHERE user_id=u AND modulo='sgg';
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF NOT public.rh_sgg_arquivo_enviar(pa) OR public.rh_sgg_arquivo_enviar(pb) OR public.rh_sgg_arquivo_enviar('empresa/empresa/teste.pdf') OR NOT public.rh_sgg_arquivo_enviar('empresa/'||filial_a||'/teste.pdf') OR public.rh_sgg_arquivo_enviar('empresa/'||filial_b||'/teste.pdf') THEN RAISE EXCEPTION 'Envio não respeitou filial'; END IF;
  checks:=checks+1;
  BEGIN
   INSERT INTO public.sgg_documentos(escopo,tipo,colaborador_id,filial_id) VALUES('colaborador','outro',b,filial_a);
   RAISE EXCEPTION 'Vínculo de outra filial foi aceito';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  checks:=checks+1;
  UPDATE public.sgg_documentos SET observacoes='permitido' WHERE id=da;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'Editor não alterou documento autorizado'; END IF;
  checks:=checks+1;
  EXECUTE 'RESET ROLE';
  UPDATE public.permissoes_usuario SET ver=false WHERE user_id=u AND modulo='sgg';
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF EXISTS(SELECT 1 FROM public.sgg_documentos WHERE id=da) OR public.rh_sgg_arquivo_ler(pa) OR public.rh_sgg_arquivo_ler('fotos/'||a||'/teste.jpg') THEN RAISE EXCEPTION 'Negação expressa de consulta ignorada'; END IF;
  checks:=checks+1;
  EXECUTE 'RESET ROLE';
  FOREACH papel IN ARRAY ARRAY['admin','gerente_geral']::public.app_role[] LOOP
   DELETE FROM public.user_roles WHERE user_id=u;
   INSERT INTO public.user_roles(user_id,role) VALUES(u,papel);
   UPDATE public.permissoes_usuario SET ver=true WHERE user_id=u AND modulo='sgg';
   EXECUTE 'SET LOCAL ROLE authenticated';
   IF NOT public.rh_sgg_arquivo_ler(pa) OR NOT public.rh_sgg_arquivo_ler(pb) THEN RAISE EXCEPTION 'Acesso completo de % perdido',papel; END IF;
   checks:=checks+1;
   EXECUTE 'RESET ROLE';
  END LOOP;
  IF checks<>22 THEN RAISE EXCEPTION 'Quantidade inesperada de verificações: %',checks; END IF;
  RAISE EXCEPTION USING ERRCODE='P0099',MESSAGE='Rollback intencional';
 EXCEPTION WHEN SQLSTATE 'P0099' THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM public.sgg_documentos WHERE id IN(da,db,falso) OR arquivo_path='empresa/empresa/TESTE-RH-DUPLO.pdf') OR EXISTS(SELECT 1 FROM public.sgg_colaboradores WHERE id IN(a,b)) THEN RAISE EXCEPTION 'Dados temporários persistiram'; END IF;
 RAISE NOTICE '22 verificações de documentos aprovadas; dados/permissões de teste revertidos';
END $$;