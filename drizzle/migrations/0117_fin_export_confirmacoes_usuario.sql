ALTER TABLE public.fin_export_confirmacoes ADD COLUMN usuario_nome text, ADD COLUMN usuario_email text;
CREATE OR REPLACE FUNCTION public.fin_export_confirmacoes_carimbo() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  SELECT p.full_name, coalesce(p.email, u.email) INTO NEW.usuario_nome, NEW.usuario_email
  FROM auth.users u LEFT JOIN public.profiles p ON p.id = u.id WHERE u.id = NEW.user_id;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.fin_export_confirmacoes_carimbo() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER fin_export_confirmacoes_carimbo BEFORE INSERT ON public.fin_export_confirmacoes
  FOR EACH ROW EXECUTE FUNCTION public.fin_export_confirmacoes_carimbo();
UPDATE public.fin_export_confirmacoes c SET usuario_nome = p.full_name, usuario_email = p.email FROM public.profiles p WHERE p.id = c.user_id;