ALTER TABLE public.nora_preferencias
  ADD COLUMN aprovada boolean NOT NULL DEFAULT false,
  ADD COLUMN aprovada_por uuid,
  ADD COLUMN aprovada_em timestamptz;

CREATE OR REPLACE FUNCTION public.nora_pref_reaprovar()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    NEW.aprovada := false; NEW.aprovada_por := NULL; NEW.aprovada_em := NULL;
  ELSIF TG_OP = 'UPDATE' AND (NEW.filial, NEW.placas, NEW.formato, NEW.outras) IS DISTINCT FROM (OLD.filial, OLD.placas, OLD.formato, OLD.outras) AND NEW.aprovada AND OLD.aprovada AND NEW.user_id <> auth.uid() THEN
    NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER nora_pref_reaprovar BEFORE INSERT OR UPDATE ON public.nora_preferencias
  FOR EACH ROW EXECUTE FUNCTION public.nora_pref_reaprovar();

CREATE POLICY "pref_admin_ver" ON public.nora_preferencias FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "pref_admin_editar" ON public.nora_preferencias FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));