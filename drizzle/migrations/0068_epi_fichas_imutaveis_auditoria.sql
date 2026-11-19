ALTER TABLE public.epi_entregas
  ADD COLUMN responsavel_entrega text,
  ADD COLUMN anulada_em timestamptz,
  ADD COLUMN anulada_por uuid,
  ADD COLUMN anulada_motivo text;

CREATE TABLE public.epi_auditoria (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  colaborador_id uuid NOT NULL REFERENCES public.sgg_colaboradores(id) ON DELETE CASCADE,
  ficha_importada_id uuid REFERENCES public.epi_fichas_importadas(id) ON DELETE SET NULL,
  entrega_id uuid,
  acao text NOT NULL,
  detalhe text,
  usuario uuid DEFAULT auth.uid(),
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX epi_auditoria_colab_idx ON public.epi_auditoria (colaborador_id, criado_em);
GRANT SELECT ON public.epi_auditoria TO authenticated;
GRANT ALL ON public.epi_auditoria TO service_role;
ALTER TABLE public.epi_auditoria ENABLE ROW LEVEL SECURITY;
CREATE POLICY epi_auditoria_ler ON public.epi_auditoria FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.sgg_colaboradores c WHERE c.id = epi_auditoria.colaborador_id));

DROP POLICY IF EXISTS epi_fichas_importadas_apagar ON public.epi_fichas_importadas;
REVOKE DELETE ON public.epi_fichas_importadas FROM authenticated;

CREATE OR REPLACE FUNCTION public.tg_epi_fichas_importadas_log()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Ficha antiga anexada não pode ser excluída (documento com assinatura física).'; END IF;
  INSERT INTO public.epi_auditoria (colaborador_id, ficha_importada_id, acao, detalhe, usuario)
  VALUES (NEW.colaborador_id, NEW.id, 'ficha_anexada', NEW.arquivo_nome || ' · SHA-256 ' || NEW.arquivo_sha256, auth.uid());
  RETURN NEW;
END $$;
CREATE TRIGGER epi_fichas_importadas_log AFTER INSERT ON public.epi_fichas_importadas FOR EACH ROW EXECUTE FUNCTION public.tg_epi_fichas_importadas_log();
CREATE TRIGGER epi_fichas_importadas_nao_apaga BEFORE DELETE ON public.epi_fichas_importadas FOR EACH ROW EXECUTE FUNCTION public.tg_epi_fichas_importadas_log();
REVOKE EXECUTE ON FUNCTION public.tg_epi_fichas_importadas_log() FROM anon, authenticated;

-- Entregas da ficha em papel: não apaga; só registra devolução ou anulação (uma vez, com motivo). Tudo vai para a auditoria.
CREATE OR REPLACE FUNCTION public.tg_epi_entregas_papel()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.origem = 'ficha_papel' THEN
      INSERT INTO public.epi_auditoria (colaborador_id, ficha_importada_id, entrega_id, acao, detalhe, usuario)
      VALUES (NEW.colaborador_id, NEW.ficha_importada_id, NEW.id, 'entrega_importada', NEW.item_nome || ' · ' || to_char(NEW.entregue_em, 'DD/MM/YYYY') || ' · qtd ' || NEW.quantidade, auth.uid());
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF OLD.origem = 'ficha_papel' THEN RAISE EXCEPTION 'Entrega vinda de ficha assinada no papel não pode ser apagada: anule com motivo e lance a correta.'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.anulada_em IS NOT NULL AND (NEW.anulada_em IS DISTINCT FROM OLD.anulada_em OR NEW.anulada_motivo IS DISTINCT FROM OLD.anulada_motivo OR NEW.devolvido_em IS DISTINCT FROM OLD.devolvido_em) THEN
    RAISE EXCEPTION 'Entrega anulada não pode ser alterada.';
  END IF;
  IF NEW.anulada_em IS NOT NULL AND OLD.anulada_em IS NULL THEN
    IF length(trim(coalesce(NEW.anulada_motivo, ''))) < 5 THEN RAISE EXCEPTION 'Informe o motivo da anulação.'; END IF;
    NEW.anulada_em := now(); NEW.anulada_por := auth.uid();
    INSERT INTO public.epi_auditoria (colaborador_id, ficha_importada_id, entrega_id, acao, detalhe, usuario)
    VALUES (NEW.colaborador_id, NEW.ficha_importada_id, NEW.id, 'entrega_anulada', NEW.item_nome || ' · ' || to_char(NEW.entregue_em, 'DD/MM/YYYY') || ' · motivo: ' || NEW.anulada_motivo, auth.uid());
  ELSIF NEW.anulada_por IS DISTINCT FROM OLD.anulada_por OR NEW.anulada_motivo IS DISTINCT FROM OLD.anulada_motivo THEN
    RAISE EXCEPTION 'Use apenas a anulação.';
  END IF;
  IF OLD.origem = 'ficha_papel' AND NEW.responsavel_entrega IS DISTINCT FROM OLD.responsavel_entrega THEN
    RAISE EXCEPTION 'Dados da ficha em papel não podem ser alterados.';
  END IF;
  IF NEW.devolvido_em IS DISTINCT FROM OLD.devolvido_em AND OLD.origem = 'ficha_papel' THEN
    INSERT INTO public.epi_auditoria (colaborador_id, ficha_importada_id, entrega_id, acao, detalhe, usuario)
    VALUES (NEW.colaborador_id, NEW.ficha_importada_id, NEW.id, 'devolucao', NEW.item_nome || ' · devolvido ' || coalesce(to_char(NEW.devolvido_em, 'DD/MM/YYYY'), '—'), auth.uid());
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER epi_entregas_papel_ins AFTER INSERT ON public.epi_entregas FOR EACH ROW EXECUTE FUNCTION public.tg_epi_entregas_papel();
CREATE TRIGGER epi_entregas_papel_upd BEFORE UPDATE ON public.epi_entregas FOR EACH ROW EXECUTE FUNCTION public.tg_epi_entregas_papel();
CREATE TRIGGER epi_entregas_papel_del BEFORE DELETE ON public.epi_entregas FOR EACH ROW EXECUTE FUNCTION public.tg_epi_entregas_papel();
REVOKE EXECUTE ON FUNCTION public.tg_epi_entregas_papel() FROM anon, authenticated;

-- Originais das fichas antigas: ninguém apaga nem substitui.
CREATE POLICY "EPI fichas originais nao apaga" ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated
  USING (NOT (bucket_id = 'sgg-documentos' AND name LIKE 'epi-fichas/%'));
CREATE POLICY "EPI fichas originais nao altera" ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (NOT (bucket_id = 'sgg-documentos' AND name LIKE 'epi-fichas/%'));