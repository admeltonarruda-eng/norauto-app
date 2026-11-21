CREATE TABLE public.telemetria_politica_aceites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  nome text NOT NULL,
  cpf text NOT NULL,
  versao text NOT NULL,
  filial_id uuid,
  aceito_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, versao)
);
GRANT SELECT ON public.telemetria_politica_aceites TO authenticated;
GRANT ALL ON public.telemetria_politica_aceites TO service_role;
ALTER TABLE public.telemetria_politica_aceites ENABLE ROW LEVEL SECURITY;
CREATE POLICY "aceites: proprio ou gestao" ON public.telemetria_politica_aceites FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.telemetria_pode_ver(auth.uid()));

CREATE OR REPLACE FUNCTION public.telemetria_aceitar_politica(_versao text, _nome text, _cpf text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _u uuid := auth.uid(); _id uuid; _c text := regexp_replace(coalesce(_cpf,''), '\D', '', 'g');
BEGIN
  IF _u IS NULL THEN RAISE EXCEPTION 'Entre com seu usuário para assinar.'; END IF;
  IF length(trim(coalesce(_nome,''))) < 5 THEN RAISE EXCEPTION 'Informe seu nome completo.'; END IF;
  IF length(_c) <> 11 THEN RAISE EXCEPTION 'CPF inválido (11 números).'; END IF;
  INSERT INTO public.telemetria_politica_aceites(user_id, nome, cpf, versao, filial_id)
  VALUES (_u, trim(_nome), _c, _versao, public.filial_padrao(_u))
  ON CONFLICT (user_id, versao) DO NOTHING RETURNING id INTO _id;
  RETURN _id;
END $$;
REVOKE EXECUTE ON FUNCTION public.telemetria_aceitar_politica(text,text,text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.telemetria_aceitar_politica(text,text,text) TO authenticated;