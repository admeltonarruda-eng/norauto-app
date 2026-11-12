CREATE OR REPLACE FUNCTION public.tg_manut_os_itens_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  _status text;
BEGIN
  SELECT status INTO _status FROM public.manut_os WHERE id = COALESCE(NEW.os_id, OLD.os_id);
  IF _status IN ('concluida', 'cancelada') THEN
    RAISE EXCEPTION 'O.S. % não permite alterar itens: ela já está %.', COALESCE(NEW.os_id, OLD.os_id),
      CASE WHEN _status = 'concluida' THEN 'concluída' ELSE 'cancelada' END;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.os_id IS DISTINCT FROM OLD.os_id THEN
    RAISE EXCEPTION 'Um item não pode mudar de O.S.';
  END IF;
  IF TG_OP <> 'DELETE' AND length(trim(coalesce(NEW.descricao, ''))) = 0 THEN
    RAISE EXCEPTION 'Descreva o item da O.S.';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.tg_manut_os_itens_guard() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS manut_os_itens_guard ON public.manut_os_itens;
CREATE TRIGGER manut_os_itens_guard
BEFORE INSERT OR UPDATE OR DELETE ON public.manut_os_itens
FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_itens_guard();