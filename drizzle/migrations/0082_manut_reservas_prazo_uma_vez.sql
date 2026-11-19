
CREATE OR REPLACE FUNCTION public.tg_manut_reservas_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.t_solicitacao := now();
    IF NEW.t_inicio_contagem IS NULL OR NEW.t_inicio_contagem > now() + interval '1 minute' THEN NEW.t_inicio_contagem := now(); END IF;
    NEW.prazo_em := NULL;
    RETURN NEW;
  END IF;
  NEW.updated_at := now();
  IF NEW.t_solicitacao <> OLD.t_solicitacao OR NEW.config_snapshot <> OLD.config_snapshot OR NEW.valor_diaria_referencia <> OLD.valor_diaria_referencia
     OR NEW.t_inicio_contagem <> OLD.t_inicio_contagem OR (OLD.prazo_em IS NOT NULL AND NEW.prazo_em IS DISTINCT FROM OLD.prazo_em) THEN
    RAISE EXCEPTION 'Prazo, horário da solicitação e diária ficam congelados na abertura da reserva.';
  END IF;
  IF OLD.prazo_em IS NULL AND NEW.prazo_em IS NOT NULL AND (NEW.prazo_em < OLD.t_inicio_contagem OR OLD.created_at < now() - interval '10 minutes') THEN
    RAISE EXCEPTION 'Prazo inválido.';
  END IF;
  IF NEW.t_entrega_efetiva IS NOT NULL AND OLD.t_entrega_efetiva IS NULL THEN
    IF NEW.entrega_evidencia IS NULL THEN RAISE EXCEPTION 'Registre a evidência da entrega (km, combustível, checklist ou foto).'; END IF;
    IF NEW.t_entrega_efetiva > now() + interval '5 minutes' THEN RAISE EXCEPTION 'A entrega não pode ser no futuro.'; END IF;
  ELSIF OLD.t_entrega_efetiva IS NOT NULL AND NEW.t_entrega_efetiva IS DISTINCT FROM OLD.t_entrega_efetiva THEN
    RAISE EXCEPTION 'A entrega já registrada não pode ser alterada.';
  END IF;
  IF NEW.status = 'CANCELADA' AND OLD.status <> 'CANCELADA' AND coalesce(trim(NEW.motivo_cancelamento),'') = '' THEN
    RAISE EXCEPTION 'Informe o motivo do cancelamento.';
  END IF;
  IF NEW.isencao_aprovada_por IS DISTINCT FROM OLD.isencao_aprovada_por AND NEW.isencao_aprovada_por IS NOT NULL THEN
    IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral') OR public.has_role(auth.uid(),'gestor')) THEN
      RAISE EXCEPTION 'Isenção só pode ser aprovada por gestor, gerente geral ou admin.';
    END IF;
    IF coalesce(trim(NEW.isencao_motivo),'') = '' OR coalesce(trim(NEW.isencao_justificativa),'') = '' OR coalesce(trim(NEW.isencao_anexo),'') = '' THEN
      RAISE EXCEPTION 'Isenção exige motivo, justificativa e anexo.';
    END IF;
    NEW.isencao_aprovada_por := auth.uid(); NEW.isencao_aprovada_em := now();
  END IF;
  RETURN NEW;
END $$;
