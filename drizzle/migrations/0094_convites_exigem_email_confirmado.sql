CREATE OR REPLACE FUNCTION public.accept_pending_invites()
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); _email text; _inv RECORD; _n integer := 0; _b uuid;
BEGIN
  IF _uid IS NULL THEN RETURN 0; END IF;
  SELECT u.email INTO _email FROM auth.users u WHERE u.id = _uid AND u.email_confirmed_at IS NOT NULL;
  IF _email IS NULL THEN RETURN 0; END IF;
  FOR _inv IN SELECT * FROM public.organization_invites
               WHERE status = 'pendente' AND lower(email) = lower(_email) LOOP
    INSERT INTO public.organization_roles (organization_id, user_id, role)
    VALUES (_inv.organization_id, _uid, _inv.org_role) ON CONFLICT DO NOTHING;
    INSERT INTO public.user_roles (user_id, role)
    VALUES (_uid, _inv.app_role) ON CONFLICT DO NOTHING;
    UPDATE public.profiles SET organization_id = COALESCE(organization_id, _inv.organization_id) WHERE id = _uid;
    FOREACH _b IN ARRAY _inv.branch_ids LOOP
      INSERT INTO public.branch_access (user_id, branch_id) VALUES (_uid, _b) ON CONFLICT DO NOTHING;
    END LOOP;
    UPDATE public.organization_invites SET status = 'aceito', accepted_at = now() WHERE id = _inv.id;
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END $function$;
REVOKE EXECUTE ON FUNCTION public.accept_pending_invites() FROM anon, public;
GRANT EXECUTE ON FUNCTION public.accept_pending_invites() TO authenticated;