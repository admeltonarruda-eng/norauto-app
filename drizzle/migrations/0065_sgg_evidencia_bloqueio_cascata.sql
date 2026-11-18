CREATE OR REPLACE FUNCTION public.sgg_evidencia_bloqueio()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid := coalesce(NEW.acao_id, OLD.acao_id); _st text;
BEGIN
  SELECT a.status INTO _st FROM public.sgg_acoes a WHERE a.id = _id;
  IF NOT FOUND THEN
    -- ação sendo excluída (cascata): nada a registrar
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF _st = 'concluida' THEN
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
REVOKE EXECUTE ON FUNCTION public.sgg_evidencia_bloqueio() FROM PUBLIC, anon, authenticated;