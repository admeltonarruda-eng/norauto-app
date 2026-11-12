DO $$ DECLARE d text; BEGIN
  SELECT pg_get_functiondef('public.tg_manut_os_esteira()'::regprocedure) INTO d;
  EXECUTE replace(d, '''movida''', '''etapa''');
END $$;