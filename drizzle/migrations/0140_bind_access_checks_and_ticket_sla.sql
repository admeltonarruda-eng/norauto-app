CREATE OR REPLACE FUNCTION public.contrato_filial_ok(_u uuid, _filial uuid, _contract uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT (auth.uid() IS NULL OR _u = auth.uid()) AND (public.ve_tudo(_u)
      OR (_filial IS NOT NULL AND _filial IN (SELECT public.filiais_efetivas(_u)))
      OR EXISTS (SELECT 1 FROM public.contract_filiais cf
                  WHERE cf.contract_id = _contract AND cf.filial_id IN (SELECT public.filiais_efetivas(_u))))
$$;

CREATE OR REPLACE FUNCTION public.contrato_na_filial(_u uuid, _contract uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT (auth.uid() IS NULL OR _u = auth.uid()) AND EXISTS (SELECT 1 FROM public.contracts c WHERE c.id = _contract
                   AND public.contrato_filial_ok(_u, c.filial_id, c.id))
$$;

CREATE OR REPLACE FUNCTION public.chamado_atende(_u uuid, _setor uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT (auth.uid() IS NULL OR _u = auth.uid()) AND (public.has_role(_u,'admin') OR public.has_role(_u,'gerente_geral') OR EXISTS (SELECT 1 FROM chamado_membros WHERE user_id=_u AND setor_id=_setor))
$$;

CREATE OR REPLACE FUNCTION public.chamado_config_pode(_u uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT (auth.uid() IS NULL OR _u = auth.uid()) AND (public.has_role(_u,'admin') OR public.has_role(_u,'gerente_geral'))
$$;

CREATE OR REPLACE FUNCTION public.chamado_interno(_u uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT (auth.uid() IS NULL OR _u = auth.uid()) AND EXISTS (SELECT 1 FROM user_roles WHERE user_id=_u AND role IN ('admin','gestor','fiscal','analista','gerente_geral'))
$$;

CREATE OR REPLACE FUNCTION public.can_fiscal_review_measurement(_user_id uuid, _measurement_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT (auth.uid() IS NULL OR _user_id = auth.uid()) AND (public.has_role(_user_id, 'admin')
    OR (public.has_role(_user_id, 'fiscal') AND EXISTS (
        SELECT 1 FROM public.measurements m JOIN public.contracts c ON c.id = m.contract_id
         WHERE m.id = _measurement_id AND c.fiscal_id = _user_id
           AND public.user_can_access_measurement(_user_id, _measurement_id))))
$$;

-- Mirrors somarHorasUteis (Mon-Fri 08:00-18:00, fixed UTC-3).
CREATE OR REPLACE FUNCTION public.chamado_somar_horas_uteis(_de timestamptz, _horas numeric)
 RETURNS timestamptz LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public'
AS $$
DECLARE
  t timestamp := (_de AT TIME ZONE 'UTC') - interval '3 hours';
  restante interval := make_interval(mins => round(_horas * 60)::int);
  ini timestamp; fim timestamp; cabe interval; g int := 0;
BEGIN
  LOOP
    g := g + 1; IF g > 10000 THEN RAISE EXCEPTION 'prazo fora do limite'; END IF;
    ini := date_trunc('day', t) + interval '8 hours';
    fim := date_trunc('day', t) + interval '18 hours';
    IF extract(dow FROM t) IN (0,6) OR t >= fim THEN t := ini + interval '1 day'; CONTINUE; END IF;
    IF t < ini THEN t := ini; END IF;
    cabe := fim - t;
    IF restante <= cabe THEN RETURN ((t + restante) + interval '3 hours') AT TIME ZONE 'UTC'; END IF;
    restante := restante - cabe;
    t := ini + interval '1 day';
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION public.chamado_somar_horas_uteis(timestamptz, numeric) FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION public.chamados_antes()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE s record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM chamados c WHERE c.solicitante_id = NEW.solicitante_id AND c.servico_id = NEW.servico_id
      AND c.item_id IS NOT DISTINCT FROM NEW.item_id AND public.nome_norm(c.titulo) = public.nome_norm(NEW.titulo)
      AND c.created_at > now() - interval '24 hours' AND c.status NOT IN ('cancelado')) THEN
      RAISE EXCEPTION 'Você já abriu um chamado igual nas últimas 24 horas.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM chamado_servicos sv WHERE sv.id = NEW.servico_id AND sv.setor_id = NEW.setor_id) THEN
      RAISE EXCEPTION 'Serviço não pertence ao setor.';
    END IF;
    IF NEW.impacto NOT IN ('alto','medio','baixo') OR NEW.urgencia NOT IN ('alta','media','baixa') THEN
      RAISE EXCEPTION 'Impacto ou urgência inválidos.';
    END IF;
    NEW.prioridade := CASE NEW.impacto
      WHEN 'alto' THEN CASE NEW.urgencia WHEN 'alta' THEN 'P1' WHEN 'media' THEN 'P2' ELSE 'P3' END
      WHEN 'medio' THEN CASE NEW.urgencia WHEN 'alta' THEN 'P2' WHEN 'media' THEN 'P3' ELSE 'P4' END
      ELSE CASE NEW.urgencia WHEN 'alta' THEN 'P3' ELSE 'P4' END END;
    SELECT tpr_horas, tmr_horas INTO s FROM chamado_sla WHERE setor_id = NEW.setor_id AND prioridade = NEW.prioridade LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'Setor sem SLA configurado.'; END IF;
    NEW.prazo_resposta := public.chamado_somar_horas_uteis(now(), s.tpr_horas);
    NEW.prazo_solucao := public.chamado_somar_horas_uteis(now(), s.tmr_horas);
    RETURN NEW;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND coalesce(current_setting('chamados.rpc', true),'') <> '1' THEN
    RAISE EXCEPTION 'Mude o status pela ação do chamado.';
  END IF;
  IF coalesce(current_setting('chamados.rpc', true),'') <> '1' AND (NEW.prazo_resposta <> OLD.prazo_resposta OR NEW.prazo_solucao <> OLD.prazo_solucao OR NEW.solicitante_id <> OLD.solicitante_id OR NEW.reaberturas <> OLD.reaberturas
     OR NEW.prioridade IS DISTINCT FROM OLD.prioridade OR NEW.impacto IS DISTINCT FROM OLD.impacto OR NEW.urgencia IS DISTINCT FROM OLD.urgencia) THEN
    RAISE EXCEPTION 'Prazos, prioridade e solicitante não podem ser alterados.';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $function$;