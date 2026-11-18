ALTER TABLE public.sgg_auditorias
  ADD COLUMN IF NOT EXISTS nota_recebida numeric,
  ADD COLUMN IF NOT EXISTS nota_recebida_texto text,
  ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS arquivo_path text,
  ADD COLUMN IF NOT EXISTS arquivo_nome text;

ALTER TABLE public.sgg_acoes ADD COLUMN IF NOT EXISTS tratativa text;

CREATE TABLE public.sgg_acao_evidencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  acao_id uuid NOT NULL REFERENCES public.sgg_acoes(id) ON DELETE CASCADE,
  arquivo_path text NOT NULL,
  arquivo_nome text NOT NULL,
  mime text,
  tamanho bigint,
  descricao text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sgg_acao_evidencias_acao ON public.sgg_acao_evidencias(acao_id);
GRANT SELECT, INSERT, DELETE ON public.sgg_acao_evidencias TO authenticated;
GRANT ALL ON public.sgg_acao_evidencias TO service_role;
ALTER TABLE public.sgg_acao_evidencias ENABLE ROW LEVEL SECURITY;
CREATE POLICY sgg_acao_evidencias_ver ON public.sgg_acao_evidencias FOR SELECT TO authenticated
  USING ((SELECT public.sgg_pode(auth.uid())) AND EXISTS (SELECT 1 FROM public.sgg_acoes a WHERE a.id = acao_id));
CREATE POLICY sgg_acao_evidencias_incluir ON public.sgg_acao_evidencias FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.sgg_pode(auth.uid())) AND EXISTS (SELECT 1 FROM public.sgg_acoes a WHERE a.id = acao_id));
CREATE POLICY sgg_acao_evidencias_excluir ON public.sgg_acao_evidencias FOR DELETE TO authenticated
  USING ((SELECT public.sgg_pode(auth.uid())) AND EXISTS (SELECT 1 FROM public.sgg_acoes a WHERE a.id = acao_id));

CREATE TABLE public.sgg_acao_tratativas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  acao_id uuid NOT NULL REFERENCES public.sgg_acoes(id) ON DELETE CASCADE,
  tipo text NOT NULL DEFAULT 'nota',
  texto text NOT NULL,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sgg_acao_tratativas_acao ON public.sgg_acao_tratativas(acao_id, created_at);
GRANT SELECT, INSERT ON public.sgg_acao_tratativas TO authenticated;
GRANT ALL ON public.sgg_acao_tratativas TO service_role;
ALTER TABLE public.sgg_acao_tratativas ENABLE ROW LEVEL SECURITY;
CREATE POLICY sgg_acao_tratativas_ver ON public.sgg_acao_tratativas FOR SELECT TO authenticated
  USING ((SELECT public.sgg_pode(auth.uid())) AND EXISTS (SELECT 1 FROM public.sgg_acoes a WHERE a.id = acao_id));
CREATE POLICY sgg_acao_tratativas_incluir ON public.sgg_acao_tratativas FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.sgg_pode(auth.uid())) AND tipo = 'nota' AND length(trim(texto)) > 0
    AND created_by = auth.uid() AND EXISTS (SELECT 1 FROM public.sgg_acoes a WHERE a.id = acao_id));

-- Fechamento: só com tratativa + evidência; ação concluída não muda a tratativa.
CREATE OR REPLACE FUNCTION public.sgg_acoes_valida_fechamento()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'concluida' THEN
    IF TG_OP = 'INSERT' THEN
      RAISE EXCEPTION 'Uma ação nova não pode nascer concluída: registre a tratativa e anexe a evidência primeiro.';
    END IF;
    IF OLD.status IS DISTINCT FROM 'concluida' THEN
      IF coalesce(trim(NEW.tratativa), '') = '' THEN
        RAISE EXCEPTION 'Para concluir a ação, descreva a tratativa (o que foi feito).';
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.sgg_acao_evidencias e WHERE e.acao_id = NEW.id) THEN
        RAISE EXCEPTION 'Para concluir a ação, anexe pelo menos uma evidência.';
      END IF;
      IF NEW.concluida_em IS NULL THEN NEW.concluida_em := now(); END IF;
    ELSIF NEW.tratativa IS DISTINCT FROM OLD.tratativa THEN
      RAISE EXCEPTION 'Ação concluída: reabra para alterar a tratativa.';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER sgg_acoes_fechamento BEFORE INSERT OR UPDATE ON public.sgg_acoes
  FOR EACH ROW EXECUTE FUNCTION public.sgg_acoes_valida_fechamento();

CREATE OR REPLACE FUNCTION public.sgg_evidencia_bloqueio()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid := coalesce(NEW.acao_id, OLD.acao_id);
BEGIN
  IF EXISTS (SELECT 1 FROM public.sgg_acoes a WHERE a.id = _id AND a.status = 'concluida') THEN
    RAISE EXCEPTION 'Ação concluída: reabra para alterar as evidências.';
  END IF;
  IF TG_OP = 'DELETE' THEN
    INSERT INTO public.sgg_acao_tratativas(acao_id, tipo, texto, created_by)
    VALUES (OLD.acao_id, 'evidencia', 'Evidência removida: ' || OLD.arquivo_nome, auth.uid());
    RETURN OLD;
  END IF;
  INSERT INTO public.sgg_acao_tratativas(acao_id, tipo, texto, created_by)
  VALUES (NEW.acao_id, 'evidencia', 'Evidência anexada: ' || NEW.arquivo_nome, auth.uid());
  RETURN NEW;
END $$;
CREATE TRIGGER sgg_evidencia_bloqueio BEFORE INSERT OR DELETE ON public.sgg_acao_evidencias
  FOR EACH ROW EXECUTE FUNCTION public.sgg_evidencia_bloqueio();

-- Histórico automático de situação, prazo, responsável e tratativa.
CREATE OR REPLACE FUNCTION public.sgg_acoes_log()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _st jsonb := '{"aberta":"Aberta","em_andamento":"Em andamento","concluida":"Concluída"}';
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.sgg_acao_tratativas(acao_id, tipo, texto, created_by)
    VALUES (NEW.id, 'criada', 'Ação criada' || coalesce(' · responsável ' || NEW.responsavel, '') || coalesce(' · prazo ' || to_char(NEW.prazo, 'DD/MM/YYYY'), ''), auth.uid());
    RETURN NEW;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.sgg_acao_tratativas(acao_id, tipo, texto, created_by)
    VALUES (NEW.id, 'status', 'Situação: ' || coalesce(_st->>OLD.status, OLD.status) || ' → ' || coalesce(_st->>NEW.status, NEW.status), auth.uid());
  END IF;
  IF NEW.prazo IS DISTINCT FROM OLD.prazo THEN
    INSERT INTO public.sgg_acao_tratativas(acao_id, tipo, texto, created_by)
    VALUES (NEW.id, 'prazo', 'Prazo: ' || coalesce(to_char(OLD.prazo, 'DD/MM/YYYY'), '—') || ' → ' || coalesce(to_char(NEW.prazo, 'DD/MM/YYYY'), '—'), auth.uid());
  END IF;
  IF NEW.responsavel IS DISTINCT FROM OLD.responsavel THEN
    INSERT INTO public.sgg_acao_tratativas(acao_id, tipo, texto, created_by)
    VALUES (NEW.id, 'responsavel', 'Responsável: ' || coalesce(OLD.responsavel, '—') || ' → ' || coalesce(NEW.responsavel, '—'), auth.uid());
  END IF;
  IF NEW.tratativa IS DISTINCT FROM OLD.tratativa AND coalesce(trim(NEW.tratativa), '') <> '' THEN
    INSERT INTO public.sgg_acao_tratativas(acao_id, tipo, texto, created_by)
    VALUES (NEW.id, 'tratativa', 'Tratativa: ' || NEW.tratativa, auth.uid());
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER sgg_acoes_log AFTER INSERT OR UPDATE ON public.sgg_acoes
  FOR EACH ROW EXECUTE FUNCTION public.sgg_acoes_log();

REVOKE EXECUTE ON FUNCTION public.sgg_evidencia_bloqueio() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sgg_acoes_log() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sgg_acoes_valida_fechamento() FROM PUBLIC, anon;