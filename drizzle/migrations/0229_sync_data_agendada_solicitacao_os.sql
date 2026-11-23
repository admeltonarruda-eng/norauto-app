CREATE OR REPLACE FUNCTION public.manut_sync_data_agendada() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF pg_trigger_depth() > 1 OR NEW.data_agendada IS NULL OR NEW.data_agendada IS NOT DISTINCT FROM OLD.data_agendada THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'manut_solicitacoes' THEN
    IF NEW.os_id IS NOT NULL THEN
      UPDATE manut_os SET data_agendada = NEW.data_agendada WHERE id = NEW.os_id AND status NOT IN ('concluida','cancelada') AND data_agendada IS DISTINCT FROM NEW.data_agendada;
    END IF;
  ELSE
    UPDATE manut_solicitacoes SET data_agendada = NEW.data_agendada WHERE os_id = NEW.id AND data_agendada IS DISTINCT FROM NEW.data_agendada;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.manut_sync_data_agendada() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER manut_sol_sync_data_agendada AFTER UPDATE OF data_agendada ON public.manut_solicitacoes FOR EACH ROW EXECUTE FUNCTION public.manut_sync_data_agendada();
CREATE TRIGGER manut_os_sync_data_agendada AFTER UPDATE OF data_agendada ON public.manut_os FOR EACH ROW EXECUTE FUNCTION public.manut_sync_data_agendada();
UPDATE public.manut_os o SET data_agendada = s.data_agendada FROM public.manut_solicitacoes s
 WHERE s.os_id = o.id AND s.data_agendada IS NOT NULL AND o.status NOT IN ('concluida','cancelada') AND o.data_agendada IS DISTINCT FROM s.data_agendada;