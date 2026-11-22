CREATE TABLE public.telemetria_politica_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token text NOT NULL UNIQUE,
  versao text NOT NULL,
  motorista_nome text NOT NULL,
  telefone text,
  filial_id uuid,
  criado_por uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  expira_em timestamptz NOT NULL,
  revogado_em timestamptz,
  assinado_em timestamptz,
  assinado_nome text,
  assinado_cpf text,
  assinado_ip text
);
GRANT SELECT ON public.telemetria_politica_links TO authenticated;
GRANT ALL ON public.telemetria_politica_links TO service_role;
ALTER TABLE public.telemetria_politica_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY "links: gestao le" ON public.telemetria_politica_links FOR SELECT TO authenticated
  USING (public.telemetria_pode_ver(auth.uid()));

CREATE OR REPLACE FUNCTION public.telemetria_politica_link_guarda() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Links de assinatura não podem ser apagados.'; END IF;
  IF OLD.assinado_em IS NOT NULL THEN RAISE EXCEPTION 'Link já assinado não pode ser alterado.'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER telemetria_politica_link_guarda BEFORE UPDATE OR DELETE ON public.telemetria_politica_links
  FOR EACH ROW EXECUTE FUNCTION public.telemetria_politica_link_guarda();

CREATE OR REPLACE FUNCTION public.telemetria_politica_criar_link(_versao text, _nome text, _telefone text, _dias integer DEFAULT 7)
RETURNS public.telemetria_politica_links LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _u uuid := auth.uid(); _r public.telemetria_politica_links;
BEGIN
  IF _u IS NULL OR NOT public.telemetria_pode_ver(_u) THEN RAISE EXCEPTION 'Sem permissão para enviar a política.'; END IF;
  IF length(trim(coalesce(_nome,''))) < 3 THEN RAISE EXCEPTION 'Informe o nome do motorista.'; END IF;
  INSERT INTO public.telemetria_politica_links(token, versao, motorista_nome, telefone, filial_id, criado_por, expira_em)
  VALUES (replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-',''), _versao, trim(_nome),
    nullif(regexp_replace(coalesce(_telefone,''), '\D', '', 'g'), ''), public.filial_padrao(_u), _u,
    now() + make_interval(days => greatest(1, least(coalesce(_dias,7), 30))))
  RETURNING * INTO _r;
  RETURN _r;
END $$;
REVOKE EXECUTE ON FUNCTION public.telemetria_politica_criar_link(text,text,text,integer) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.telemetria_politica_criar_link(text,text,text,integer) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.telemetria_politica_link_guarda() FROM anon, public, authenticated;