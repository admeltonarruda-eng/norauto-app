ALTER TABLE public.manut_os_assinaturas DROP CONSTRAINT IF EXISTS manut_os_assinaturas_papel_check;
ALTER TABLE public.manut_os_assinaturas ADD CONSTRAINT manut_os_assinaturas_papel_check
  CHECK (papel = ANY (ARRAY['mecanico'::text, 'lider'::text, 'assistente'::text, 'responsavel'::text]));

CREATE OR REPLACE FUNCTION public.manut_os_link_assinatura(_os_id uuid, _papel text, _nome text, _contato text DEFAULT NULL::text, _dias integer DEFAULT 7)
 RETURNS manut_os_assinaturas
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE _r public.manut_os_assinaturas;
BEGIN
  IF _papel NOT IN ('mecanico','lider','assistente','responsavel') THEN RAISE EXCEPTION 'Tipo de assinatura inválido.'; END IF;
  IF length(trim(coalesce(_nome,''))) < 2 THEN RAISE EXCEPTION 'Informe o nome de quem vai assinar.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.manut_os WHERE id = _os_id) THEN RAISE EXCEPTION 'O.S. não encontrada ou sem acesso.'; END IF;
  UPDATE public.manut_os_assinaturas SET revogado_em = now() WHERE os_id = _os_id AND papel = _papel AND revogado_em IS NULL;
  INSERT INTO public.manut_os_assinaturas (os_id, papel, nome, contato, token, expira_em)
  VALUES (_os_id, _papel, trim(_nome), nullif(trim(coalesce(_contato,'')), ''),
    replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
    now() + make_interval(days => greatest(1, least(coalesce(_dias, 7), 30))))
  RETURNING * INTO _r;
  RETURN _r;
END $function$;