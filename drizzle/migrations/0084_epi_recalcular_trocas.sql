CREATE OR REPLACE FUNCTION public.tg_epi_itens_recalcular_trocas()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.troca_dias IS DISTINCT FROM OLD.troca_dias THEN
    UPDATE public.epi_entregas e
       SET troca_prevista = CASE WHEN NEW.troca_dias IS NULL THEN NULL ELSE e.entregue_em + NEW.troca_dias END
     WHERE e.item_id = NEW.id AND e.anulada_em IS NULL
       AND e.troca_prevista IS DISTINCT FROM CASE WHEN NEW.troca_dias IS NULL THEN NULL ELSE e.entregue_em + NEW.troca_dias END;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_epi_itens_recalcular_trocas() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS epi_itens_recalcular_trocas ON public.epi_itens;
CREATE TRIGGER epi_itens_recalcular_trocas AFTER UPDATE OF troca_dias ON public.epi_itens
  FOR EACH ROW EXECUTE FUNCTION public.tg_epi_itens_recalcular_trocas();

CREATE OR REPLACE FUNCTION public.epi_recalcular_trocas()
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  UPDATE public.epi_entregas e
     SET troca_prevista = CASE WHEN i.troca_dias IS NULL THEN NULL ELSE e.entregue_em + i.troca_dias END
    FROM public.epi_itens i
   WHERE i.id = e.item_id AND e.anulada_em IS NULL
     AND e.troca_prevista IS DISTINCT FROM CASE WHEN i.troca_dias IS NULL THEN NULL ELSE e.entregue_em + i.troca_dias END;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.epi_recalcular_trocas() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.epi_recalcular_trocas() TO authenticated;