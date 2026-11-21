-- Prefix with SELECT set_config('rh.teste.usuario', '<temporary agent-test user UUID>', true);
DO $$
DECLARE u uuid:=nullif(current_setting('rh.teste.usuario',true),'')::uuid;
 matriz uuid; filial_a uuid; filial_b uuid; ca uuid:=gen_random_uuid(); cb uuid:=gen_random_uuid();
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=u AND email LIKE 'agent-test+%') THEN RAISE EXCEPTION 'Conta temporária obrigatória'; END IF;
 SELECT id INTO matriz FROM public.filiais WHERE is_matriz AND ativo LIMIT 1;
 SELECT id INTO filial_a FROM public.filiais WHERE NOT is_matriz AND ativo ORDER BY id LIMIT 1;
 SELECT id INTO filial_b FROM public.filiais WHERE NOT is_matriz AND ativo AND id<>filial_a ORDER BY id LIMIT 1;
 IF matriz IS NULL OR filial_a IS NULL OR filial_b IS NULL THEN RAISE EXCEPTION 'Filiais necessárias ausentes'; END IF;
 BEGIN
  DELETE FROM public.user_roles WHERE user_id=u;
  INSERT INTO public.user_roles(user_id,role) VALUES(u,'analista');
  DELETE FROM public.filial_acessos WHERE user_id=u;
  INSERT INTO public.filial_acessos(user_id,filial_id) VALUES(u,matriz);
  UPDATE public.profiles SET filial_ativa=NULL WHERE id=u;
  INSERT INTO public.permissoes_usuario(user_id,modulo,ver,editar) VALUES(u,'folha',true,false)
   ON CONFLICT(user_id,modulo) DO UPDATE SET ver=true,editar=false;
  INSERT INTO public.sgg_colaboradores(id,nome,filial_id) VALUES(ca,'TESTE-RH-MATRIZ-A',filial_a),(cb,'TESTE-RH-MATRIZ-B',filial_b);
  PERFORM set_config('request.jwt.claim.sub',u::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF NOT public.rh_folha_global('ver') OR NOT public.rh_folha_colaborador(ca,'ver') OR NOT public.rh_folha_colaborador(cb,'ver') OR NOT public.rh_folha_colaborador(NULL,'ver') THEN RAISE EXCEPTION 'Matriz perdeu acesso consolidado'; END IF;
  EXECUTE 'RESET ROLE';
  UPDATE public.profiles SET filial_ativa=filial_a WHERE id=u;
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF public.rh_folha_global('ver') OR NOT public.rh_folha_colaborador(ca,'ver') OR public.rh_folha_colaborador(cb,'ver') OR public.rh_folha_colaborador(NULL,'ver') THEN RAISE EXCEPTION 'Filial ativa não limitou a leitura'; END IF;
  EXECUTE 'RESET ROLE';
  UPDATE public.permissoes_usuario SET ver=false WHERE user_id=u AND modulo='folha';
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF public.rh_folha_colaborador(ca,'ver') THEN RAISE EXCEPTION 'Matriz ganhou acesso sem permissão de folha'; END IF;
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION USING ERRCODE='P0099',MESSAGE='Rollback intencional';
 EXCEPTION WHEN SQLSTATE 'P0099' THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM public.sgg_colaboradores WHERE id IN(ca,cb)) THEN RAISE EXCEPTION 'Fixture persistiu'; END IF;
 RAISE NOTICE '3 verificações de matriz, filial ativa e negação aprovadas; rollback confirmado';
END $$;