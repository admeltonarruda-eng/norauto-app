CREATE OR REPLACE FUNCTION public.tg_folha_auditar()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _n jsonb; _o jsonb;
BEGIN
  IF TG_OP <> 'DELETE' THEN _n := to_jsonb(NEW); END IF;
  IF TG_OP <> 'INSERT' THEN _o := to_jsonb(OLD); END IF;
  IF TG_TABLE_NAME = 'folha_comprovantes' AND TG_OP = 'UPDATE'
     AND (_n->'status') IS NOT DISTINCT FROM (_o->'status')
     AND (_n->'funcionario_id') IS NOT DISTINCT FROM (_o->'funcionario_id') THEN
    RETURN NEW;
  END IF;
  INSERT INTO public.folha_auditoria (tabela, registro_id, acao, antes, depois, usuario)
  VALUES (TG_TABLE_NAME, ((COALESCE(_n,_o))->>'id')::uuid, lower(TG_OP), _o, _n, auth.uid());
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $function$;