CREATE TABLE public.bm_padroes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  versao text NOT NULL UNIQUE,
  descricao text NOT NULL DEFAULT '',
  layout jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho','em_validacao','validado','substituido')),
  criado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  validado_por uuid,
  validado_em timestamptz
);
CREATE UNIQUE INDEX bm_padroes_um_vigente ON public.bm_padroes ((true)) WHERE status = 'validado';
GRANT SELECT, INSERT, UPDATE ON public.bm_padroes TO authenticated;
GRANT ALL ON public.bm_padroes TO service_role;
ALTER TABLE public.bm_padroes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ver padrões de BM" ON public.bm_padroes FOR SELECT TO authenticated USING (true);
CREATE POLICY "Criar padrão de BM" ON public.bm_padroes FOR INSERT TO authenticated
  WITH CHECK ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral')) AND status = 'rascunho');
CREATE POLICY "Editar padrão de BM" ON public.bm_padroes FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral'))
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral'));

CREATE OR REPLACE FUNCTION public.bm_padroes_guarda() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.status IN ('validado','substituido') THEN
    IF NOT (OLD.status = 'validado' AND NEW.status = 'substituido'
            AND NEW.versao = OLD.versao AND NEW.layout = OLD.layout AND NEW.descricao = OLD.descricao) THEN
      RAISE EXCEPTION 'Versão % já validada não pode ser alterada; crie uma nova versão.', OLD.versao;
    END IF;
  END IF;
  IF NEW.status = 'validado' AND OLD.status <> 'validado' THEN
    IF OLD.status <> 'em_validacao' THEN RAISE EXCEPTION 'Envie a versão para validação antes de validar.'; END IF;
    NEW.validado_por := auth.uid(); NEW.validado_em := now();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER bm_padroes_guarda BEFORE UPDATE ON public.bm_padroes FOR EACH ROW EXECUTE FUNCTION public.bm_padroes_guarda();

CREATE OR REPLACE FUNCTION public.validar_bm_padrao(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral')) THEN
    RAISE EXCEPTION 'Somente admin ou gerente geral validam o padrão de BM.';
  END IF;
  UPDATE public.bm_padroes SET status = 'substituido' WHERE status = 'validado' AND id <> _id;
  UPDATE public.bm_padroes SET status = 'validado' WHERE id = _id;
END $$;
REVOKE EXECUTE ON FUNCTION public.validar_bm_padrao(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validar_bm_padrao(uuid) TO authenticated;

CREATE TABLE public.bm_emitidos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  measurement_id uuid NOT NULL REFERENCES public.measurements(id) ON DELETE CASCADE,
  contract_id uuid NOT NULL,
  padrao_id uuid NOT NULL REFERENCES public.bm_padroes(id),
  conteudo jsonb NOT NULL,
  hash text NOT NULL,
  emitido_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.bm_emitidos TO authenticated;
GRANT ALL ON public.bm_emitidos TO service_role;
ALTER TABLE public.bm_emitidos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ver BMs emitidos" ON public.bm_emitidos FOR SELECT TO authenticated USING (public.user_can_access_contract(auth.uid(), contract_id));
CREATE POLICY "Emitir BM" ON public.bm_emitidos FOR INSERT TO authenticated WITH CHECK (
  public.user_can_access_contract(auth.uid(), contract_id)
  AND EXISTS (SELECT 1 FROM public.measurements m WHERE m.id = measurement_id AND m.contract_id = bm_emitidos.contract_id)
  AND EXISTS (SELECT 1 FROM public.bm_padroes p WHERE p.id = padrao_id AND p.status = 'validado')
  AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral') OR public.has_role(auth.uid(),'gestor') OR public.has_role(auth.uid(),'fiscal')));