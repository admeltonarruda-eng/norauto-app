-- Sinistro na O.S. corretiva
ALTER TABLE public.manut_os
  ADD COLUMN sinistro boolean NOT NULL DEFAULT false,
  ADD COLUMN sinistro_bo text,
  ADD COLUMN sinistro_data timestamptz,
  ADD COLUMN sinistro_local text,
  ADD COLUMN sinistro_condutor text,
  ADD COLUMN sinistro_terceiros boolean NOT NULL DEFAULT false,
  ADD COLUMN sinistro_seguradora text,
  ADD COLUMN sinistro_numero text,
  ADD COLUMN sinistro_relato text;

-- Documentos da O.S. (B.O., CNH, CRLV, fotos da avaria...) — arquivos em manut-os-anexos/<os_id>/docs/
CREATE TABLE public.manut_os_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  os_id uuid NOT NULL REFERENCES public.manut_os(id) ON DELETE CASCADE,
  tipo text NOT NULL,
  arquivo_path text NOT NULL,
  arquivo_nome text,
  observacao text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX manut_os_documentos_os_idx ON public.manut_os_documentos (os_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.manut_os_documentos TO authenticated;
GRANT ALL ON public.manut_os_documentos TO service_role;
ALTER TABLE public.manut_os_documentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_os_documentos_filial ON public.manut_os_documentos FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = manut_os_documentos.os_id))
  WITH CHECK (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = manut_os_documentos.os_id));
CREATE TRIGGER manut_os_documentos_guard BEFORE INSERT OR UPDATE OR DELETE ON public.manut_os_documentos
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_anexos_guard();

-- Checklist do veículo na entrada (início) e na saída (final)
CREATE TABLE public.manut_os_checklists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  os_id uuid NOT NULL REFERENCES public.manut_os(id) ON DELETE CASCADE,
  momento text NOT NULL CHECK (momento IN ('entrada', 'saida')),
  itens jsonb NOT NULL DEFAULT '[]'::jsonb,
  km integer,
  combustivel text,
  responsavel text,
  observacoes text,
  realizado_em timestamptz NOT NULL DEFAULT now(),
  created_by uuid DEFAULT auth.uid(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (os_id, momento)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.manut_os_checklists TO authenticated;
GRANT ALL ON public.manut_os_checklists TO service_role;
ALTER TABLE public.manut_os_checklists ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_os_checklists_filial ON public.manut_os_checklists FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = manut_os_checklists.os_id))
  WITH CHECK (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = manut_os_checklists.os_id));
CREATE TRIGGER manut_os_checklists_guard BEFORE INSERT OR UPDATE OR DELETE ON public.manut_os_checklists
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_anexos_guard();

CREATE OR REPLACE FUNCTION public.tg_manut_os_checklist_ordem()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _km_entrada integer;
BEGIN
  IF NEW.momento = 'saida' THEN
    SELECT km INTO _km_entrada FROM manut_os_checklists WHERE os_id = NEW.os_id AND momento = 'entrada';
    IF NOT FOUND THEN RAISE EXCEPTION 'Faça primeiro o checklist de entrada do veículo.'; END IF;
    IF _km_entrada IS NOT NULL AND NEW.km IS NOT NULL AND NEW.km < _km_entrada THEN
      RAISE EXCEPTION 'Hodômetro de saída menor que o de entrada.';
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER manut_os_checklists_ordem BEFORE INSERT OR UPDATE ON public.manut_os_checklists
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_checklist_ordem();

-- Relatório técnico de avarias: uma justificativa por peça trocada/reparada
CREATE TABLE public.manut_os_laudo_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  os_id uuid NOT NULL REFERENCES public.manut_os(id) ON DELETE CASCADE,
  compra_item_id uuid REFERENCES public.manut_os_compra_itens(id) ON DELETE SET NULL,
  peca text NOT NULL,
  avaria text NOT NULL,
  causa text,
  decisao text NOT NULL DEFAULT 'troca' CHECK (decisao IN ('troca', 'reparo')),
  justificativa text NOT NULL,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX manut_os_laudo_itens_os_idx ON public.manut_os_laudo_itens (os_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.manut_os_laudo_itens TO authenticated;
GRANT ALL ON public.manut_os_laudo_itens TO service_role;
ALTER TABLE public.manut_os_laudo_itens ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_os_laudo_itens_filial ON public.manut_os_laudo_itens FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = manut_os_laudo_itens.os_id))
  WITH CHECK (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = manut_os_laudo_itens.os_id));
CREATE TRIGGER manut_os_laudo_itens_guard BEFORE INSERT OR UPDATE OR DELETE ON public.manut_os_laudo_itens
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_anexos_guard();

-- Conclusão da corretiva: mesmas pendências do módulo os-corretiva; dados do sinistro travam após concluir/cancelar
CREATE OR REPLACE FUNCTION public.tg_manut_os_corretiva_conclusao()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _falta text[] := '{}'; _p record;
BEGIN
  IF OLD.status IN ('concluida', 'cancelada') AND (
       NEW.sinistro IS DISTINCT FROM OLD.sinistro OR NEW.sinistro_bo IS DISTINCT FROM OLD.sinistro_bo
    OR NEW.sinistro_data IS DISTINCT FROM OLD.sinistro_data OR NEW.sinistro_local IS DISTINCT FROM OLD.sinistro_local
    OR NEW.sinistro_condutor IS DISTINCT FROM OLD.sinistro_condutor OR NEW.sinistro_terceiros IS DISTINCT FROM OLD.sinistro_terceiros
    OR NEW.sinistro_seguradora IS DISTINCT FROM OLD.sinistro_seguradora OR NEW.sinistro_numero IS DISTINCT FROM OLD.sinistro_numero
    OR NEW.sinistro_relato IS DISTINCT FROM OLD.sinistro_relato) THEN
    RAISE EXCEPTION 'A O.S. já está encerrada — os dados do sinistro não podem mais ser alterados.';
  END IF;

  IF NEW.tipo = 'corretiva' AND NEW.status = 'concluida' AND OLD.status IS DISTINCT FROM 'concluida' THEN
    IF NOT EXISTS (SELECT 1 FROM manut_os_checklists WHERE os_id = NEW.id AND momento = 'entrada') THEN _falta := _falta || 'checklist de entrada'; END IF;
    IF NOT EXISTS (SELECT 1 FROM manut_os_checklists WHERE os_id = NEW.id AND momento = 'saida') THEN _falta := _falta || 'checklist de saída'; END IF;
    IF NEW.sinistro THEN
      IF coalesce(btrim(NEW.sinistro_bo), '') = '' THEN _falta := _falta || 'número do B.O.'; END IF;
      IF NOT EXISTS (SELECT 1 FROM manut_os_documentos WHERE os_id = NEW.id AND tipo = 'bo') THEN _falta := _falta || 'boletim de ocorrência'; END IF;
      IF NOT EXISTS (SELECT 1 FROM manut_os_documentos WHERE os_id = NEW.id AND tipo = 'fotos_avaria') THEN _falta := _falta || 'fotos da avaria'; END IF;
      IF NOT EXISTS (SELECT 1 FROM manut_os_documentos WHERE os_id = NEW.id AND tipo = 'cnh_condutor') THEN _falta := _falta || 'CNH do condutor'; END IF;
      IF NOT EXISTS (SELECT 1 FROM manut_os_documentos WHERE os_id = NEW.id AND tipo = 'crlv') THEN _falta := _falta || 'CRLV'; END IF;
    END IF;
    FOR _p IN SELECT c.id, c.descricao FROM manut_os_compra_itens c WHERE c.os_id = NEW.id AND c.tipo = 'peca' LOOP
      IF NOT EXISTS (SELECT 1 FROM manut_os_laudo_itens l WHERE l.os_id = NEW.id
                       AND (l.compra_item_id = _p.id OR (l.compra_item_id IS NULL AND lower(btrim(l.peca)) = lower(btrim(_p.descricao))))
                       AND length(btrim(l.avaria)) >= 5 AND length(btrim(l.justificativa)) >= 10)
        OR NOT EXISTS (SELECT 1 FROM manut_os_fotos f WHERE f.compra_item_id = _p.id AND f.momento = 'antes')
        OR NOT EXISTS (SELECT 1 FROM manut_os_fotos f WHERE f.compra_item_id = _p.id AND f.momento = 'depois') THEN
        _falta := _falta || ('laudo/fotos de ' || _p.descricao);
      END IF;
    END LOOP;
    IF array_length(_falta, 1) > 0 THEN
      RAISE EXCEPTION 'Para concluir a corretiva falta: %.', array_to_string(_falta, '; ');
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER manut_os_corretiva_conclusao BEFORE UPDATE ON public.manut_os
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_corretiva_conclusao();

-- Leitura dos arquivos da O.S.: inclui os documentos (mesmas condições de permissão e filial de antes)
DROP POLICY IF EXISTS manut_os_anexos_ler ON storage.objects;
CREATE POLICY manut_os_anexos_ler ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'manut-os-anexos'
  AND (SELECT public.sgg_pode((SELECT auth.uid())))
  AND EXISTS (
    SELECT 1 FROM public.manut_os o JOIN public.manut_veiculos v ON v.id = o.veiculo_id
    WHERE o.id::text = (storage.foldername(objects.name))[1]
      AND ((SELECT public.ve_tudo((SELECT auth.uid()))) OR (v.filial_id IS NOT NULL AND v.filial_id IN (SELECT public.filiais_efetivas((SELECT auth.uid())))))
  )
  AND (
    owner_id = (SELECT auth.uid())::text
    OR EXISTS (SELECT 1 FROM public.manut_os_orcamentos r WHERE r.arquivo_path = objects.name AND r.os_id::text = (storage.foldername(objects.name))[1])
    OR EXISTS (SELECT 1 FROM public.manut_os_fotos f WHERE f.arquivo_path = objects.name AND f.os_id::text = (storage.foldername(objects.name))[1])
    OR EXISTS (SELECT 1 FROM public.manut_os_documentos d WHERE d.arquivo_path = objects.name AND d.os_id::text = (storage.foldername(objects.name))[1])
  )
);