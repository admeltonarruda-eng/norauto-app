-- Run with supabase--run_sql, prefixed by:
-- SELECT set_config('rh.teste.usuario', '<temporary agent-test user UUID>', true);
-- Requires a disposable authenticated test account; every fixture/permission change rolls back.
DO $$
DECLARE u uuid:=nullif(current_setting('rh.teste.usuario',true),'')::uuid;
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); fa uuid:=gen_random_uuid(); fb uuid:=gen_random_uuid(); fu uuid:=gen_random_uuid();
 filial_a uuid; filial_b uuid; comp uuid; n integer; checks integer:=0; papel public.app_role;
 baseline text; posterior text;
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=u AND email LIKE 'agent-test+%') THEN RAISE EXCEPTION 'Conta temporária de teste obrigatória'; END IF;
 SELECT md5(coalesce(string_agg(to_jsonb(f)::text,'|' ORDER BY id),'')) INTO baseline FROM public.folha_funcionarios f;
 SELECT id INTO filial_a FROM public.filiais WHERE NOT is_matriz AND ativo ORDER BY id LIMIT 1;
 SELECT id INTO filial_b FROM public.filiais WHERE NOT is_matriz AND ativo AND id<>filial_a ORDER BY id LIMIT 1;
 SELECT id INTO comp FROM public.folha_competencias WHERE etapa IN ('preparacao','importacao','validacao') ORDER BY id LIMIT 1;
 IF filial_a IS NULL OR filial_b IS NULL OR comp IS NULL THEN RAISE EXCEPTION 'Teste precisa de duas filiais e uma competência aberta'; END IF;
 BEGIN
  DELETE FROM public.user_roles WHERE user_id=u;
  DELETE FROM public.filial_acessos WHERE user_id=u;
  INSERT INTO public.filial_acessos(user_id,filial_id) VALUES(u,filial_a);
  UPDATE public.profiles SET filial_ativa=NULL WHERE id=u;
  INSERT INTO public.permissoes_usuario(user_id,modulo,ver,editar,excluir,aprovar) VALUES(u,'folha',true,false,false,false)
   ON CONFLICT(user_id,modulo) DO UPDATE SET ver=true,editar=false,excluir=false,aprovar=false;
  INSERT INTO public.sgg_colaboradores(id,nome,filial_id) VALUES(a,'TESTE-RH-SIGILO-A',filial_a),(b,'TESTE-RH-SIGILO-B',filial_b);
  INSERT INTO public.folha_funcionarios(id,competencia_id,colaborador_id,matricula,nome,salario_contratual)
   VALUES(fa,comp,a,fa::text,'TESTE-RH-SIGILO-A',1234),(fb,comp,b,fb::text,'TESTE-RH-SIGILO-B',5678),(fu,comp,NULL,fu::text,'TESTE-RH-SIGILO-SEM-VINCULO',9999);
  FOREACH papel IN ARRAY ARRAY['analista','gestor','fiscal','ti','motorista','fornecedor']::public.app_role[] LOOP
   DELETE FROM public.user_roles WHERE user_id=u;
   INSERT INTO public.user_roles(user_id,role) VALUES(u,papel);
   PERFORM set_config('request.jwt.claim.sub',u::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
   EXECUTE 'SET LOCAL ROLE authenticated';
   SELECT count(*) INTO n FROM public.folha_funcionarios WHERE id IN(fa,fb,fu);
   IF n<>1 OR NOT EXISTS(SELECT 1 FROM public.folha_funcionarios WHERE id=fa AND salario_contratual=1234) THEN RAISE EXCEPTION 'Perfil % não isolou salário por filial',papel; END IF;
   checks:=checks+1;
   IF NOT public.rh_folha_comprovante(fa,ARRAY[]::uuid[],comp,'ver') OR public.rh_folha_comprovante(fa,ARRAY[fb],comp,'ver') OR public.rh_folha_comprovante(NULL,ARRAY[]::uuid[],comp,'ver') THEN RAISE EXCEPTION 'Comprovante misto/sem vínculo vazou'; END IF;
   checks:=checks+1;
   IF EXISTS(SELECT 1 FROM public.folha_competencias WHERE id=comp) OR NOT EXISTS(SELECT 1 FROM public.rh_folha_competencias WHERE id=comp AND observacoes IS NULL) THEN RAISE EXCEPTION 'Cabeçalho seguro não protegeu observações'; END IF;
   checks:=checks+1;
   UPDATE public.folha_funcionarios SET salario_contratual=1 WHERE id=fa;
   GET DIAGNOSTICS n=ROW_COUNT;
   IF n<>0 THEN RAISE EXCEPTION 'Consulta ganhou edição'; END IF;
   checks:=checks+1;
   BEGIN
    PERFORM public.folha_mudar_etapa(comp,'validacao');
    RAISE EXCEPTION 'Fechamento sem escopo completo foi permitido';
   EXCEPTION WHEN raise_exception THEN
    IF SQLERRM<>'Competência indisponível ou sem acesso completo.' THEN RAISE; END IF;
   END;
   checks:=checks+1;
   EXECUTE 'RESET ROLE';
  END LOOP;
  UPDATE public.permissoes_usuario SET ver=false WHERE user_id=u AND modulo='folha';
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF EXISTS(SELECT 1 FROM public.folha_funcionarios WHERE id=fa) OR EXISTS(SELECT 1 FROM public.rh_folha_competencias WHERE id=comp) THEN RAISE EXCEPTION 'Negação expressa de consulta ignorada'; END IF;
  checks:=checks+1;
  EXECUTE 'RESET ROLE';
  UPDATE public.permissoes_usuario SET ver=true,editar=true WHERE user_id=u AND modulo='folha';
  EXECUTE 'SET LOCAL ROLE authenticated';
  UPDATE public.folha_funcionarios SET salario_contratual=2345 WHERE id=fa;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'Editor não alterou sua filial'; END IF;
  UPDATE public.folha_funcionarios SET salario_contratual=1 WHERE id=fb;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'Editor alterou outra filial'; END IF;
  checks:=checks+1;
  EXECUTE 'RESET ROLE';
  FOREACH papel IN ARRAY ARRAY['admin','gerente_geral']::public.app_role[] LOOP
   DELETE FROM public.user_roles WHERE user_id=u;
   INSERT INTO public.user_roles(user_id,role) VALUES(u,papel);
   EXECUTE 'SET LOCAL ROLE authenticated';
   SELECT count(*) INTO n FROM public.folha_funcionarios WHERE id IN(fa,fb,fu);
   IF n<>3 OR NOT public.rh_folha_global('ver') THEN RAISE EXCEPTION 'Acesso completo existente de % perdido',papel; END IF;
   checks:=checks+1;
   EXECUTE 'RESET ROLE';
  END LOOP;
  IF checks<>34 THEN RAISE EXCEPTION 'Quantidade de verificações inesperada: %',checks; END IF;
  RAISE EXCEPTION USING ERRCODE='P0099',MESSAGE='Rollback intencional';
 EXCEPTION WHEN SQLSTATE 'P0099' THEN NULL;
 END;
 SELECT md5(coalesce(string_agg(to_jsonb(f)::text,'|' ORDER BY id),'')) INTO posterior FROM public.folha_funcionarios f;
 IF baseline IS DISTINCT FROM posterior OR EXISTS(SELECT 1 FROM public.sgg_colaboradores WHERE id IN(a,b)) THEN RAISE EXCEPTION 'Dados temporários persistiram'; END IF;
 RAISE NOTICE '34 verificações de folha aprovadas; dados e permissões temporários revertidos';
END $$;