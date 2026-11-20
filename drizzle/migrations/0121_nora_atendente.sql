
CREATE TABLE public.manut_robos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE,
  nome text NOT NULL,
  filial_id uuid,
  local text,
  status text NOT NULL DEFAULT 'operando' CHECK (status IN ('operando','parado','em_manutencao','alarme','desligado')),
  ultima_leitura_em timestamptz,
  observacao text,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.manut_robos TO authenticated;
GRANT ALL ON public.manut_robos TO service_role;
ALTER TABLE public.manut_robos ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_robos_ver ON public.manut_robos FOR SELECT TO authenticated
  USING ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT public.filiais_efetivas(auth.uid())))));
CREATE POLICY manut_robos_incluir ON public.manut_robos FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.sgg_pode(auth.uid())) AND (SELECT public.tem_permissao(auth.uid(),'manutencao','editar')) AND ((SELECT public.ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT public.filiais_permitidas(auth.uid())))));
CREATE POLICY manut_robos_editar ON public.manut_robos FOR UPDATE TO authenticated
  USING ((SELECT public.sgg_pode(auth.uid())) AND (SELECT public.tem_permissao(auth.uid(),'manutencao','editar')) AND ((SELECT public.ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT public.filiais_permitidas(auth.uid())))))
  WITH CHECK ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT public.filiais_permitidas(auth.uid())))));

CREATE TABLE public.manut_lancamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  filial_id uuid,
  veiculo_id uuid,
  robo_id uuid REFERENCES public.manut_robos(id),
  tipo text NOT NULL CHECK (tipo IN ('ocorrencia','horas','custo','leitura','observacao')),
  descricao text NOT NULL,
  valor numeric,
  data date NOT NULL DEFAULT current_date,
  criado_por uuid DEFAULT auth.uid(),
  origem text NOT NULL DEFAULT 'manual',
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (veiculo_id IS NOT NULL OR robo_id IS NOT NULL)
);
GRANT SELECT ON public.manut_lancamentos TO authenticated;
GRANT ALL ON public.manut_lancamentos TO service_role;
ALTER TABLE public.manut_lancamentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_lancamentos_ver ON public.manut_lancamentos FOR SELECT TO authenticated
  USING ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT public.filiais_efetivas(auth.uid())))));

CREATE TABLE public.nora_conversas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  titulo text NOT NULL DEFAULT 'Nova conversa',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX nora_conversas_user_idx ON public.nora_conversas(user_id, updated_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nora_conversas TO authenticated;
GRANT ALL ON public.nora_conversas TO service_role;
ALTER TABLE public.nora_conversas ENABLE ROW LEVEL SECURITY;
CREATE POLICY nora_conversas_dono ON public.nora_conversas FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE TABLE public.nora_mensagens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversa_id uuid NOT NULL REFERENCES public.nora_conversas(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  msg_id text NOT NULL,
  role text NOT NULL,
  parts jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conversa_id, msg_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nora_mensagens TO authenticated;
GRANT ALL ON public.nora_mensagens TO service_role;
ALTER TABLE public.nora_mensagens ENABLE ROW LEVEL SECURITY;
CREATE POLICY nora_mensagens_dono ON public.nora_mensagens FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.nora_conversas c WHERE c.id = conversa_id AND c.user_id = auth.uid()));

CREATE TABLE public.nora_acoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  usuario_nome text,
  usuario_email text,
  conversa_id uuid,
  ferramenta text NOT NULL CHECK (ferramenta IN ('agendar_preventiva','abrir_corretiva','registrar_lancamento')),
  parametros jsonb NOT NULL DEFAULT '{}'::jsonb,
  resumo text NOT NULL,
  status text NOT NULL DEFAULT 'proposta' CHECK (status IN ('proposta','executada','cancelada','falhou','expirada')),
  antes jsonb,
  depois jsonb,
  erro text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expira_em timestamptz NOT NULL DEFAULT now() + interval '30 minutes',
  decidido_em timestamptz
);
CREATE INDEX nora_acoes_user_idx ON public.nora_acoes(user_id, created_at DESC);
GRANT SELECT, INSERT ON public.nora_acoes TO authenticated;
GRANT ALL ON public.nora_acoes TO service_role;
ALTER TABLE public.nora_acoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY nora_acoes_ver ON public.nora_acoes FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE POLICY nora_acoes_propor ON public.nora_acoes FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND status = 'proposta' AND antes IS NULL AND depois IS NULL AND decidido_em IS NULL);

CREATE OR REPLACE FUNCTION public.nora_acoes_carimbo() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  SELECT p.full_name, p.email INTO NEW.usuario_nome, NEW.usuario_email FROM public.profiles p WHERE p.id = NEW.user_id;
  NEW.expira_em := now() + interval '30 minutes';
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.nora_acoes_carimbo() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER nora_acoes_carimbo BEFORE INSERT ON public.nora_acoes FOR EACH ROW EXECUTE FUNCTION public.nora_acoes_carimbo();

CREATE OR REPLACE FUNCTION public.nora_decidir_acao(_id uuid, _confirmar boolean)
RETURNS public.nora_acoes LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  a public.nora_acoes;
  uid uuid := auth.uid();
  v public.manut_veiculos;
  r public.manut_robos;
  p jsonb;
  etapa_id uuid; etapa_nome text;
  nova public.manut_solicitacoes;
  lanc public.manut_lancamentos;
  nome text;
  alvo_filial uuid;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Não autenticado'; END IF;
  SELECT * INTO a FROM public.nora_acoes WHERE id = _id AND user_id = uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ação não encontrada'; END IF;
  IF a.status <> 'proposta' THEN RETURN a; END IF;
  IF NOT _confirmar THEN
    UPDATE public.nora_acoes SET status='cancelada', decidido_em=now() WHERE id=_id RETURNING * INTO a; RETURN a;
  END IF;
  IF a.expira_em < now() THEN
    UPDATE public.nora_acoes SET status='expirada', decidido_em=now() WHERE id=_id RETURNING * INTO a; RETURN a;
  END IF;
  p := a.parametros;
  BEGIN
    IF NOT (public.sgg_pode(uid) AND public.tem_permissao(uid,'manutencao','editar')) THEN
      RAISE EXCEPTION 'Você não tem permissão para incluir registros de manutenção';
    END IF;
    SELECT full_name INTO nome FROM public.profiles WHERE id = uid;

    IF p ? 'placa' AND coalesce(p->>'placa','') <> '' THEN
      SELECT * INTO v FROM public.manut_veiculos
        WHERE regexp_replace(upper(placa),'[^A-Z0-9]','','g') = regexp_replace(upper(p->>'placa'),'[^A-Z0-9]','','g') AND coalesce(ativo,true) LIMIT 1;
      IF NOT FOUND THEN RAISE EXCEPTION 'Veículo % não encontrado', p->>'placa'; END IF;
      alvo_filial := v.filial_id;
    ELSIF p ? 'robo' AND coalesce(p->>'robo','') <> '' THEN
      SELECT * INTO r FROM public.manut_robos WHERE upper(codigo) = upper(p->>'robo') AND ativo LIMIT 1;
      IF NOT FOUND THEN RAISE EXCEPTION 'Robô % não encontrado', p->>'robo'; END IF;
      alvo_filial := r.filial_id;
    ELSE
      RAISE EXCEPTION 'Informe a placa ou o código do robô';
    END IF;
    IF NOT (public.ve_tudo(uid) OR (alvo_filial IS NOT NULL AND alvo_filial IN (SELECT public.filiais_permitidas(uid)))) THEN
      RAISE EXCEPTION 'Este ativo é de uma filial que você não pode alterar';
    END IF;

    IF a.ferramenta IN ('agendar_preventiva','abrir_corretiva') THEN
      IF v.id IS NULL THEN RAISE EXCEPTION 'Preventiva e corretiva precisam de um veículo (placa)'; END IF;
      IF a.ferramenta = 'agendar_preventiva' THEN
        SELECT e.id, e.nome INTO etapa_id, etapa_nome FROM public.manut_etapas e WHERE e.ativo AND lower(e.nome) = 'agendada' LIMIT 1;
      END IF;
      IF etapa_id IS NULL THEN
        SELECT e.id, e.nome INTO etapa_id, etapa_nome FROM public.manut_etapas e WHERE e.ativo AND e.tipo = 'inicial' ORDER BY e.ordem LIMIT 1;
      END IF;
      IF etapa_id IS NULL THEN RAISE EXCEPTION 'Esteira de manutenção não configurada'; END IF;
      INSERT INTO public.manut_solicitacoes (veiculo_id, placa, filial_id, etapa_id, categoria, descricao, prioridade, data_agendada, solicitante, solicitante_nome, origem, km)
      VALUES (v.id, v.placa, v.filial_id, etapa_id,
        CASE WHEN a.ferramenta='agendar_preventiva' THEN 'Preventiva' ELSE 'Corretiva' END,
        coalesce(nullif(p->>'descricao',''), CASE WHEN a.ferramenta='agendar_preventiva' THEN 'Preventiva agendada pela Nora' ELSE 'Corretiva aberta pela Nora' END),
        nullif(p->>'prioridade',''), nullif(p->>'data','')::date, uid, nome, 'NORA', v.km_atual)
      RETURNING * INTO nova;
      INSERT INTO public.manut_solicitacao_historico (solicitacao_id, acao, para_etapa, nota)
      VALUES (nova.id, 'criada', etapa_nome, 'Aberta pela Nora com confirmação de ' || coalesce(nome,'usuário'));
      UPDATE public.nora_acoes SET status='executada', decidido_em=now(),
        antes = jsonb_build_object('registro', NULL, 'veiculo', jsonb_build_object('id',v.id,'placa',v.placa,'km_atual',v.km_atual,'filial_id',v.filial_id)),
        depois = jsonb_build_object('tabela','manut_solicitacoes','registro', to_jsonb(nova))
      WHERE id=_id RETURNING * INTO a;
    ELSIF a.ferramenta = 'registrar_lancamento' THEN
      INSERT INTO public.manut_lancamentos (filial_id, veiculo_id, robo_id, tipo, descricao, valor, data, criado_por, origem)
      VALUES (alvo_filial, v.id, r.id, coalesce(nullif(p->>'tipo',''),'ocorrencia'), coalesce(nullif(p->>'descricao',''),'Lançamento pela Nora'),
        nullif(p->>'valor','')::numeric, coalesce(nullif(p->>'data','')::date, current_date), uid, 'nora')
      RETURNING * INTO lanc;
      UPDATE public.nora_acoes SET status='executada', decidido_em=now(),
        antes = jsonb_build_object('registro', NULL, 'ativo', CASE WHEN v.id IS NOT NULL THEN jsonb_build_object('placa',v.placa) ELSE jsonb_build_object('robo',r.codigo,'status',r.status) END),
        depois = jsonb_build_object('tabela','manut_lancamentos','registro', to_jsonb(lanc))
      WHERE id=_id RETURNING * INTO a;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    UPDATE public.nora_acoes SET status='falhou', decidido_em=now(), erro=SQLERRM WHERE id=_id RETURNING * INTO a;
  END;
  RETURN a;
END $$;
REVOKE EXECUTE ON FUNCTION public.nora_decidir_acao(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nora_decidir_acao(uuid, boolean) TO authenticated;
