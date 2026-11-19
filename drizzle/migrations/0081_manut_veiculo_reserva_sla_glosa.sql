
CREATE OR REPLACE FUNCTION public.manut_interno() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role::text IN ('admin','gestor','fiscal','analista','gerente_geral'))
$$;
REVOKE EXECUTE ON FUNCTION public.manut_interno() FROM anon, public;
GRANT EXECUTE ON FUNCTION public.manut_interno() TO authenticated;

CREATE TABLE public.manut_reserva_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escopo text NOT NULL CHECK (escopo IN ('cliente','contrato','filial','global')),
  contract_id uuid REFERENCES public.contracts(id),
  cliente_cnpj text,
  cliente_nome text,
  filial_id uuid REFERENCES public.filiais(id),
  sla_horas numeric NOT NULL DEFAULT 24 CHECK (sla_horas >= 0),
  unidade_contagem text NOT NULL DEFAULT 'HORAS_CORRIDAS' CHECK (unidade_contagem IN ('HORAS_CORRIDAS','HORAS_UTEIS','JANELA_OPERACIONAL')),
  janela_dias int[] NOT NULL DEFAULT '{1,2,3,4,5}',
  janela_inicio text NOT NULL DEFAULT '08:00',
  janela_fim text NOT NULL DEFAULT '18:00',
  feriados text[] NOT NULL DEFAULT '{}',
  inicio_contagem text NOT NULL DEFAULT 'T_SOLICITACAO' CHECK (inicio_contagem IN ('T_SOLICITACAO','T_CONFIRMACAO_NECESSIDADE','T_APROVACAO_CLIENTE')),
  tolerancia_minutos int NOT NULL DEFAULT 0,
  suspensoes_permitidas text[] NOT NULL DEFAULT '{recusa_veiculo,ausencia_cliente,pendencia_documental,restricao_autoridade}',
  teto_diarias_evento int,
  teto_diarias_mes int,
  valor_diaria numeric NOT NULL DEFAULT 0 CHECK (valor_diaria >= 0),
  janela_preventiva_horas numeric NOT NULL DEFAULT 24,
  vigencia_inicio date NOT NULL DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date,
  vigencia_fim date,
  observacao text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((escopo='cliente') = (cliente_cnpj IS NOT NULL)),
  CHECK ((escopo='contrato') = (contract_id IS NOT NULL)),
  CHECK ((escopo='filial') = (filial_id IS NOT NULL))
);
GRANT SELECT, INSERT, UPDATE ON public.manut_reserva_config TO authenticated;
GRANT ALL ON public.manut_reserva_config TO service_role;
ALTER TABLE public.manut_reserva_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_reserva_config_ler ON public.manut_reserva_config FOR SELECT TO authenticated USING (public.manut_interno());
CREATE POLICY manut_reserva_config_nova ON public.manut_reserva_config FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral') OR public.has_role(auth.uid(),'gestor'));

-- Nova versão encerra a anterior do mesmo escopo; versões nunca são editadas nem apagadas.
CREATE OR REPLACE FUNCTION public.tg_manut_reserva_config_versao() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION 'Versões de SLA não podem ser alteradas: cadastre uma nova versão.'; END IF;
  UPDATE public.manut_reserva_config SET vigencia_fim = NEW.vigencia_inicio - 1
   WHERE id <> NEW.id AND escopo = NEW.escopo AND vigencia_fim IS NULL AND vigencia_inicio < NEW.vigencia_inicio
     AND coalesce(contract_id::text,'') = coalesce(NEW.contract_id::text,'')
     AND coalesce(left(regexp_replace(cliente_cnpj,'\D','','g'),8),'') = coalesce(left(regexp_replace(NEW.cliente_cnpj,'\D','','g'),8),'')
     AND coalesce(filial_id::text,'') = coalesce(NEW.filial_id::text,'');
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.tg_manut_reserva_config_trava() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('role', true) = 'authenticated' OR auth.uid() IS NOT NULL THEN
    IF pg_trigger_depth() <= 1 THEN RAISE EXCEPTION 'Versões de SLA não podem ser alteradas: cadastre uma nova versão.'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER manut_reserva_config_versao AFTER INSERT ON public.manut_reserva_config FOR EACH ROW EXECUTE FUNCTION public.tg_manut_reserva_config_versao();
CREATE TRIGGER manut_reserva_config_trava BEFORE UPDATE ON public.manut_reserva_config FOR EACH ROW EXECUTE FUNCTION public.tg_manut_reserva_config_trava();

CREATE TABLE public.manut_reservas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  os_id uuid REFERENCES public.manut_os(id),
  solicitacao_id uuid REFERENCES public.manut_solicitacoes(id),
  veiculo_id uuid NOT NULL REFERENCES public.manut_veiculos(id),
  contract_id uuid REFERENCES public.contracts(id),
  filial_id uuid REFERENCES public.filiais(id),
  placa_em_manutencao text NOT NULL,
  placa_reserva text,
  veiculo_reserva_id uuid REFERENCES public.manut_veiculos(id),
  status text NOT NULL DEFAULT 'PENDENTE_ALOCACAO' CHECK (status IN ('NAO_APLICAVEL','PENDENTE_ALOCACAO','PROGRAMADA','ENTREGUE_NO_PRAZO','ENTREGUE_COM_ATRASO','NAO_ENTREGUE','CANCELADA')),
  motivo_necessidade text,
  criticidade text NOT NULL DEFAULT 'NORMAL' CHECK (criticidade IN ('NORMAL','CRITICO','RESERVA_TECNICA')),
  t_solicitacao timestamptz NOT NULL DEFAULT now(),
  t_inicio_contagem timestamptz NOT NULL DEFAULT now(),
  prazo_em timestamptz,
  t_promessa_entrega timestamptz,
  t_entrega_efetiva timestamptz,
  entrega_evidencia jsonb,
  config_id uuid REFERENCES public.manut_reserva_config(id),
  config_snapshot jsonb NOT NULL,
  config_alerta text,
  valor_diaria_referencia numeric NOT NULL DEFAULT 0,
  motivo_cancelamento text,
  isencao_motivo text,
  isencao_justificativa text,
  isencao_anexo text,
  isencao_aprovada_por uuid,
  isencao_aprovada_em timestamptz,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX manut_reservas_os_unica ON public.manut_reservas(os_id) WHERE os_id IS NOT NULL AND status <> 'CANCELADA';
GRANT SELECT, INSERT, UPDATE ON public.manut_reservas TO authenticated;
GRANT ALL ON public.manut_reservas TO service_role;
ALTER TABLE public.manut_reservas ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_reservas_filial ON public.manut_reservas FOR ALL TO authenticated
  USING (public.manut_interno() AND EXISTS (SELECT 1 FROM public.manut_veiculos v WHERE v.id = manut_reservas.veiculo_id))
  WITH CHECK (public.manut_interno() AND EXISTS (SELECT 1 FROM public.manut_veiculos v WHERE v.id = manut_reservas.veiculo_id));

CREATE OR REPLACE FUNCTION public.tg_manut_reservas_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.t_solicitacao := now();
    IF NEW.t_inicio_contagem IS NULL OR NEW.t_inicio_contagem > now() + interval '1 minute' THEN NEW.t_inicio_contagem := now(); END IF;
    RETURN NEW;
  END IF;
  NEW.updated_at := now();
  IF NEW.t_solicitacao <> OLD.t_solicitacao OR NEW.config_snapshot <> OLD.config_snapshot OR NEW.valor_diaria_referencia <> OLD.valor_diaria_referencia
     OR NEW.t_inicio_contagem <> OLD.t_inicio_contagem OR coalesce(NEW.prazo_em, 'epoch') <> coalesce(OLD.prazo_em, 'epoch') THEN
    RAISE EXCEPTION 'Prazo, horário da solicitação e diária ficam congelados na abertura da reserva.';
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
CREATE TRIGGER manut_reservas_guard BEFORE INSERT OR UPDATE ON public.manut_reservas FOR EACH ROW EXECUTE FUNCTION public.tg_manut_reservas_guard();

CREATE TABLE public.manut_reserva_suspensoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reserva_id uuid NOT NULL REFERENCES public.manut_reservas(id) ON DELETE CASCADE,
  motivo text NOT NULL CHECK (motivo IN ('recusa_veiculo','ausencia_cliente','pendencia_documental','restricao_autoridade')),
  inicio timestamptz NOT NULL,
  fim timestamptz,
  evidencia text NOT NULL CHECK (length(trim(evidencia)) > 0),
  observacao text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (fim IS NULL OR fim > inicio)
);
GRANT SELECT, INSERT, UPDATE ON public.manut_reserva_suspensoes TO authenticated;
GRANT ALL ON public.manut_reserva_suspensoes TO service_role;
ALTER TABLE public.manut_reserva_suspensoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_reserva_susp ON public.manut_reserva_suspensoes FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_reservas r WHERE r.id = reserva_id))
  WITH CHECK (EXISTS (SELECT 1 FROM public.manut_reservas r WHERE r.id = reserva_id));

CREATE TABLE public.manut_glosas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reserva_id uuid NOT NULL REFERENCES public.manut_reservas(id),
  periodo text NOT NULL CHECK (periodo ~ '^\d{4}-\d{2}$'),
  atraso_horas numeric NOT NULL DEFAULT 0,
  dias int NOT NULL DEFAULT 0,
  valor_diaria numeric NOT NULL DEFAULT 0,
  valor_total numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'provisoria' CHECK (status IN ('provisoria','consolidada','isenta','sem_glosa')),
  etapa text NOT NULL DEFAULT 'gerado' CHECK (etapa IN ('gerado','enviado','contestado','aprovado','faturado')),
  limitado_teto boolean NOT NULL DEFAULT false,
  corte_em timestamptz,
  versao_config uuid,
  config_snapshot jsonb,
  motivo_isencao text,
  aprovador uuid,
  historico jsonb NOT NULL DEFAULT '[]',
  consolidado_em timestamptz,
  consolidado_por uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (reserva_id, periodo)
);
GRANT SELECT, INSERT, UPDATE ON public.manut_glosas TO authenticated;
GRANT ALL ON public.manut_glosas TO service_role;
ALTER TABLE public.manut_glosas ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_glosas_reserva ON public.manut_glosas FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_reservas r WHERE r.id = reserva_id))
  WITH CHECK (EXISTS (SELECT 1 FROM public.manut_reservas r WHERE r.id = reserva_id));

-- Consolidada não recalcula; toda mudança guarda a versão anterior no histórico.
CREATE OR REPLACE FUNCTION public.tg_manut_glosas_versao() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  IF OLD.status = 'consolidada' AND NEW.etapa = OLD.etapa AND (NEW.valor_total <> OLD.valor_total OR NEW.dias <> OLD.dias) THEN
    RAISE EXCEPTION 'Glosa consolidada não é recalculada. Registre a contestação para voltar a provisória.';
  END IF;
  IF NEW.etapa = 'contestado' AND OLD.etapa <> 'contestado' THEN NEW.status := 'provisoria'; NEW.consolidado_em := NULL; END IF;
  NEW.historico := OLD.historico || jsonb_build_array(jsonb_build_object('em', now(), 'por', auth.uid(),
    'status', OLD.status, 'etapa', OLD.etapa, 'dias', OLD.dias, 'valor_total', OLD.valor_total, 'atraso_horas', OLD.atraso_horas));
  RETURN NEW;
END $$;
CREATE TRIGGER manut_glosas_versao BEFORE UPDATE ON public.manut_glosas FOR EACH ROW EXECUTE FUNCTION public.tg_manut_glosas_versao();
