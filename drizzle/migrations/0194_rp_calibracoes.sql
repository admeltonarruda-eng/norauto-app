CREATE TABLE public.rp_calibracoes(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL REFERENCES public.rp_achados_catalogo(codigo),
  pontos_antes integer NOT NULL, pontos_depois integer NOT NULL,
  amostra_n integer NOT NULL, taxa_aprovacao numeric(5,4) NOT NULL, motivo text NOT NULL,
  engine_version text NOT NULL, desfeito_em timestamptz, desfeito_por uuid,
  created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.rp_calibracoes TO authenticated;
GRANT ALL ON public.rp_calibracoes TO service_role;
ALTER TABLE public.rp_calibracoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY rp_cal_ver ON public.rp_calibracoes FOR SELECT TO authenticated USING ((SELECT public.rp_nivel_usuario(auth.uid())) >= 1);
CREATE OR REPLACE FUNCTION public.rp_calibracoes_guarda() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Calibrações não são excluídas'; END IF;
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM public.rp_achados_catalogo WHERE codigo = NEW.codigo AND bloqueio_duro) THEN RAISE EXCEPTION 'Bloqueio duro não é calibrado'; END IF;
    RETURN NEW; END IF;
  IF OLD.desfeito_em IS NOT NULL OR NEW.desfeito_em IS NULL OR (to_jsonb(NEW) - 'desfeito_em' - 'desfeito_por') <> (to_jsonb(OLD) - 'desfeito_em' - 'desfeito_por') THEN
    RAISE EXCEPTION 'Calibração: só é permitido marcar como desfeita'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER rp_cal_guarda BEFORE INSERT OR UPDATE OR DELETE ON public.rp_calibracoes FOR EACH ROW EXECUTE FUNCTION public.rp_calibracoes_guarda();
CREATE TRIGGER rp_cal_aud AFTER INSERT OR UPDATE ON public.rp_calibracoes FOR EACH ROW EXECUTE FUNCTION public.rp_auditar();

-- Desfazer (admin/gerente geral): devolve os pontos anteriores e marca o registro.
CREATE OR REPLACE FUNCTION public.rp_calibracao_desfazer(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c record;
BEGIN
  IF NOT public.rp_gestor(auth.uid()) THEN RAISE EXCEPTION 'Apenas admin ou gerente geral'; END IF;
  SELECT * INTO c FROM public.rp_calibracoes WHERE id = _id FOR UPDATE;
  IF c IS NULL OR c.desfeito_em IS NOT NULL THEN RAISE EXCEPTION 'Calibração inexistente ou já desfeita'; END IF;
  UPDATE public.rp_achados_catalogo SET pontos = c.pontos_antes WHERE codigo = c.codigo;
  UPDATE public.rp_calibracoes SET desfeito_em = now(), desfeito_por = auth.uid() WHERE id = _id;
END $$;
REVOKE EXECUTE ON FUNCTION public.rp_calibracao_desfazer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rp_calibracao_desfazer(uuid) TO authenticated;