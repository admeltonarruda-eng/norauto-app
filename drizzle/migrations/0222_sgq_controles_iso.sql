CREATE TABLE public.sgq_controles (
  documento_id uuid PRIMARY KEY REFERENCES public.sgq_documentos(id),
  periodicidade_meses integer NOT NULL DEFAULT 24 CHECK (periodicidade_meses BETWEEN 1 AND 120),
  obsoleto boolean NOT NULL DEFAULT false, obsoleto_motivo text, obsoleto_em timestamptz,
  atualizado_por uuid NOT NULL DEFAULT auth.uid(), atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sgq_ctrl_motivo CHECK (NOT obsoleto OR length(trim(coalesce(obsoleto_motivo,'')))>=5)
);
CREATE TABLE public.sgq_leituras (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  versao_id uuid NOT NULL REFERENCES public.sgq_versoes(id),
  usuario_id uuid NOT NULL DEFAULT auth.uid(),
  lido_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (versao_id, usuario_id)
);
GRANT SELECT, INSERT, UPDATE ON public.sgq_controles TO authenticated;
GRANT SELECT, INSERT ON public.sgq_leituras TO authenticated;
GRANT ALL ON public.sgq_controles, public.sgq_leituras TO service_role;
ALTER TABLE public.sgq_controles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sgq_leituras ENABLE ROW LEVEL SECURITY;
CREATE POLICY sgq_ctrl_ler ON public.sgq_controles FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.sgq_documentos d WHERE d.id=documento_id));
CREATE POLICY sgq_ctrl_ins ON public.sgq_controles FOR INSERT TO authenticated WITH CHECK (atualizado_por=(SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.sgq_documentos d WHERE d.id=documento_id AND public.sgq_acesso('editar',d.filial_id)));
CREATE POLICY sgq_ctrl_upd ON public.sgq_controles FOR UPDATE TO authenticated USING (EXISTS (SELECT 1 FROM public.sgq_documentos d WHERE d.id=documento_id AND public.sgq_acesso('editar',d.filial_id))) WITH CHECK (atualizado_por=(SELECT auth.uid()));
CREATE POLICY sgq_leit_ler ON public.sgq_leituras FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.sgq_versoes v WHERE v.id=versao_id));
CREATE POLICY sgq_leit_ins ON public.sgq_leituras FOR INSERT TO authenticated WITH CHECK (usuario_id=(SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.sgq_versoes v WHERE v.id=versao_id));
CREATE FUNCTION public.sgq_ctrl_auditar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  NEW.atualizado_em := now();
  IF NEW.obsoleto AND (TG_OP='INSERT' OR NOT OLD.obsoleto) THEN NEW.obsoleto_em := now(); END IF;
  IF NOT NEW.obsoleto THEN NEW.obsoleto_em := NULL; END IF;
  INSERT INTO public.sgq_auditoria(documento_id,evento,detalhes,usuario_id) VALUES (NEW.documento_id,'controle_iso_alterado',
    jsonb_build_object('periodicidade_meses',NEW.periodicidade_meses,'obsoleto',NEW.obsoleto,'motivo',NEW.obsoleto_motivo), auth.uid());
  RETURN NEW;
END $$;
CREATE TRIGGER tg_sgq_ctrl_auditar BEFORE INSERT OR UPDATE ON public.sgq_controles FOR EACH ROW EXECUTE FUNCTION public.sgq_ctrl_auditar();
REVOKE ALL ON FUNCTION public.sgq_ctrl_auditar() FROM PUBLIC, anon, authenticated;