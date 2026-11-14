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
    IF NOT EXISTS (SELECT 1 FROM manut_os_checklists WHERE os_id = NEW.id AND momento = 'entrada') THEN _falta := array_append(_falta, 'checklist de entrada'::text); END IF;
    IF NOT EXISTS (SELECT 1 FROM manut_os_checklists WHERE os_id = NEW.id AND momento = 'saida') THEN _falta := array_append(_falta, 'checklist de saída'::text); END IF;
    IF NEW.sinistro THEN
      IF coalesce(btrim(NEW.sinistro_bo), '') = '' THEN _falta := array_append(_falta, 'número do B.O.'::text); END IF;
      IF NOT EXISTS (SELECT 1 FROM manut_os_documentos WHERE os_id = NEW.id AND tipo = 'bo') THEN _falta := array_append(_falta, 'boletim de ocorrência'::text); END IF;
      IF NOT EXISTS (SELECT 1 FROM manut_os_documentos WHERE os_id = NEW.id AND tipo = 'fotos_avaria') THEN _falta := array_append(_falta, 'fotos da avaria'::text); END IF;
      IF NOT EXISTS (SELECT 1 FROM manut_os_documentos WHERE os_id = NEW.id AND tipo = 'cnh_condutor') THEN _falta := array_append(_falta, 'CNH do condutor'::text); END IF;
      IF NOT EXISTS (SELECT 1 FROM manut_os_documentos WHERE os_id = NEW.id AND tipo = 'crlv') THEN _falta := array_append(_falta, 'CRLV'::text); END IF;
    END IF;
    FOR _p IN SELECT c.id, c.descricao FROM manut_os_compra_itens c WHERE c.os_id = NEW.id AND c.tipo = 'peca' LOOP
      IF NOT EXISTS (SELECT 1 FROM manut_os_laudo_itens l WHERE l.os_id = NEW.id
                       AND (l.compra_item_id = _p.id OR (l.compra_item_id IS NULL AND lower(btrim(l.peca)) = lower(btrim(_p.descricao))))
                       AND length(btrim(l.avaria)) >= 5 AND length(btrim(l.justificativa)) >= 10)
        OR NOT EXISTS (SELECT 1 FROM manut_os_fotos f WHERE f.compra_item_id = _p.id AND f.momento = 'antes')
        OR NOT EXISTS (SELECT 1 FROM manut_os_fotos f WHERE f.compra_item_id = _p.id AND f.momento = 'depois') THEN
        _falta := array_append(_falta, ('laudo/fotos de ' || _p.descricao)::text);
      END IF;
    END LOOP;
    IF array_length(_falta, 1) > 0 THEN
      RAISE EXCEPTION 'Para concluir a corretiva falta: %.', array_to_string(_falta, '; ');
    END IF;
  END IF;
  RETURN NEW;
END $$;