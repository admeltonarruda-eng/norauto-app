CREATE TABLE public.sgq_controle_historico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  documento_id uuid NOT NULL REFERENCES public.sgq_documentos(id) ON DELETE CASCADE,
  responsavel_id uuid,
  responsavel_nome text,
  obsoleto boolean NOT NULL DEFAULT false,
  vigente_desde timestamptz NOT NULL DEFAULT now(),
  usuario_id uuid,
  origem text NOT NULL DEFAULT 'alteracao'
);
CREATE INDEX sgq_ctrl_hist_doc ON public.sgq_controle_historico(documento_id, vigente_desde);
GRANT SELECT ON public.sgq_controle_historico TO authenticated;
GRANT ALL ON public.sgq_controle_historico TO service_role;
ALTER TABLE public.sgq_controle_historico ENABLE ROW LEVEL SECURITY;
CREATE POLICY sgq_ctrl_hist_ler ON public.sgq_controle_historico FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.sgq_documentos d WHERE d.id = sgq_controle_historico.documento_id));

CREATE OR REPLACE FUNCTION public.sgq_ctrl_hist_registrar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.responsavel_id IS DISTINCT FROM OLD.responsavel_id OR NEW.obsoleto IS DISTINCT FROM OLD.obsoleto THEN
    INSERT INTO public.sgq_controle_historico(documento_id, responsavel_id, responsavel_nome, obsoleto, usuario_id)
    VALUES (NEW.documento_id, NEW.responsavel_id, NEW.responsavel_nome, NEW.obsoleto, auth.uid());
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.sgq_ctrl_hist_registrar() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER sgq_ctrl_hist AFTER INSERT OR UPDATE ON public.sgq_controles FOR EACH ROW EXECUTE FUNCTION public.sgq_ctrl_hist_registrar();

INSERT INTO public.sgq_controle_historico(documento_id, responsavel_id, responsavel_nome, obsoleto, vigente_desde, origem)
SELECT documento_id, responsavel_id, responsavel_nome, obsoleto, COALESCE(CASE WHEN obsoleto THEN obsoleto_em END, atualizado_em, now()), 'situacao_inicial'
FROM public.sgq_controles;