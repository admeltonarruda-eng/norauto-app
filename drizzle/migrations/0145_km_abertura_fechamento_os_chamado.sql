ALTER TABLE public.manut_solicitacoes ADD COLUMN IF NOT EXISTS km_fechamento integer;

CREATE OR REPLACE FUNCTION public.tg_manut_os_km_registro()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.km_abertura IS NULL THEN
      SELECT km_atual INTO NEW.km_abertura FROM public.manut_veiculos WHERE id = NEW.veiculo_id;
    END IF;
  ELSIF NEW.status = 'concluida' AND OLD.status IS DISTINCT FROM 'concluida' THEN
    IF NEW.km_fechamento IS NULL OR NEW.km_fechamento <= 0 THEN
      RAISE EXCEPTION 'Informe o km no fechamento da O.S.';
    END IF;
    IF NEW.km_abertura IS NOT NULL AND NEW.km_fechamento < NEW.km_abertura THEN
      RAISE EXCEPTION 'Km de fechamento (%) menor que o da abertura (%).', NEW.km_fechamento, NEW.km_abertura;
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.tg_manut_os_km_registro() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER manut_os_km_registro BEFORE INSERT OR UPDATE OF status, km_fechamento ON public.manut_os
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_km_registro();

CREATE OR REPLACE FUNCTION public.tg_manut_os_km_chamado()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'concluida' AND NEW.km_fechamento IS NOT NULL THEN
    UPDATE public.manut_solicitacoes SET km_fechamento = NEW.km_fechamento
     WHERE os_id = NEW.id AND km_fechamento IS DISTINCT FROM NEW.km_fechamento;
  END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.tg_manut_os_km_chamado() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER manut_os_km_chamado AFTER UPDATE OF status, km_fechamento ON public.manut_os
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_km_chamado();

UPDATE public.manut_solicitacoes s SET km_fechamento = o.km_fechamento
  FROM public.manut_os o WHERE s.os_id = o.id AND o.status = 'concluida' AND o.km_fechamento IS NOT NULL AND s.km_fechamento IS NULL;