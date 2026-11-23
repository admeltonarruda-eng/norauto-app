DROP FUNCTION IF EXISTS public.sgq_recadastrar_base(uuid,text,text);
CREATE TABLE public.sgq_revisao_correcoes(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  documento_id uuid NOT NULL REFERENCES public.sgq_documentos(id),
  versao_id uuid NOT NULL UNIQUE REFERENCES public.sgq_versoes(id),
  revisao_anterior text NOT NULL,
  revisao_nova text NOT NULL,
  motivo text NOT NULL,
  usuario_id uuid,
  criado_em timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.sgq_revisao_correcoes TO authenticated;
GRANT ALL ON public.sgq_revisao_correcoes TO service_role;
ALTER TABLE public.sgq_revisao_correcoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "SGQ lê correções de revisão" ON public.sgq_revisao_correcoes FOR SELECT TO authenticated
  USING (EXISTS(SELECT 1 FROM public.sgq_documentos d WHERE d.id=documento_id AND public.sgq_acesso('ver',d.filial_id)));
CREATE TRIGGER sgq_revisao_correcoes_imutavel BEFORE DELETE OR UPDATE ON public.sgq_revisao_correcoes FOR EACH ROW EXECUTE FUNCTION public.sgq_imutavel();

CREATE OR REPLACE FUNCTION public.sgq_recadastrar_base(_documento uuid, _motivo text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE d public.sgq_documentos; b public.sgq_versoes; c uuid;
BEGIN
  SELECT * INTO d FROM public.sgq_documentos WHERE id=_documento FOR UPDATE;
  IF NOT FOUND OR NOT public.sgq_acesso('editar',d.filial_id) THEN RAISE EXCEPTION 'Documento não acessível.'; END IF;
  IF length(trim(coalesce(_motivo,'')))<5 THEN RAISE EXCEPTION 'Informe o motivo do recadastro.'; END IF;
  SELECT * INTO b FROM public.sgq_versoes WHERE documento_id=_documento AND numero=1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Documento sem arquivo base.'; END IF;
  IF b.revisao='000' OR EXISTS(SELECT 1 FROM public.sgq_revisao_correcoes WHERE versao_id=b.id) THEN RAISE EXCEPTION 'A base deste documento já está como revisão 000.'; END IF;
  IF EXISTS(SELECT 1 FROM public.sgq_versoes WHERE documento_id=_documento AND numero>1) THEN RAISE EXCEPTION 'O documento já tem revisões posteriores; o recadastro da base só vale antes delas.'; END IF;
  INSERT INTO public.sgq_revisao_correcoes(documento_id,versao_id,revisao_anterior,revisao_nova,motivo,usuario_id)
  VALUES(_documento,b.id,b.revisao,'000',trim(_motivo),auth.uid()) RETURNING id INTO c;
  INSERT INTO public.sgq_auditoria(documento_id,versao_id,evento,detalhes,usuario_id)
  VALUES(_documento,b.id,'base_recadastrada_000',jsonb_build_object('correcao',c,'revisao_anterior',b.revisao,'revisao_nova','000','sha256',b.sha256,'motivo',trim(_motivo)),auth.uid());
  RETURN c;
END $$;
REVOKE ALL ON FUNCTION public.sgq_recadastrar_base(uuid,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.sgq_recadastrar_base(uuid,text) TO authenticated;