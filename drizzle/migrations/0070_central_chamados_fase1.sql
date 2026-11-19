CREATE TABLE public.chamado_setores (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nome text NOT NULL UNIQUE, ordem int NOT NULL DEFAULT 0, ativo boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.chamado_servicos (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), setor_id uuid NOT NULL REFERENCES public.chamado_setores(id), nome text NOT NULL, ativo boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (setor_id, nome));
CREATE TABLE public.chamado_itens (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), servico_id uuid NOT NULL REFERENCES public.chamado_servicos(id), nome text NOT NULL, ativo boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (servico_id, nome));
CREATE TABLE public.chamado_sla (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), setor_id uuid NOT NULL REFERENCES public.chamado_setores(id), prioridade text NOT NULL CHECK (prioridade IN ('P1','P2','P3','P4')), tpr_horas numeric NOT NULL CHECK (tpr_horas > 0), tmr_horas numeric NOT NULL CHECK (tmr_horas > 0), UNIQUE (setor_id, prioridade));
CREATE TABLE public.chamado_membros (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), setor_id uuid NOT NULL REFERENCES public.chamado_setores(id), user_id uuid NOT NULL, papel text NOT NULL DEFAULT 'atendente' CHECK (papel IN ('atendente','supervisor')), created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (setor_id, user_id));

CREATE TABLE public.chamados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  setor_id uuid NOT NULL REFERENCES public.chamado_setores(id),
  servico_id uuid NOT NULL REFERENCES public.chamado_servicos(id),
  item_id uuid REFERENCES public.chamado_itens(id),
  titulo text NOT NULL CHECK (length(trim(titulo)) >= 5),
  descricao text NOT NULL CHECK (length(trim(descricao)) >= 10),
  impacto text NOT NULL CHECK (impacto IN ('alto','medio','baixo')),
  urgencia text NOT NULL CHECK (urgencia IN ('alta','media','baixa')),
  prioridade text NOT NULL CHECK (prioridade IN ('P1','P2','P3','P4')),
  status text NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto','em_triagem','aguardando_aprovacao','em_atendimento','aguardando_solicitante','aguardando_terceiro','resolvido','encerrado','reaberto','cancelado')),
  solicitante_id uuid NOT NULL DEFAULT auth.uid(),
  solicitante_nome text,
  atendente_id uuid,
  filial_id uuid REFERENCES public.filiais(id),
  prazo_resposta timestamptz NOT NULL,
  prazo_solucao timestamptz NOT NULL,
  respondido_em timestamptz,
  resolvido_em timestamptz,
  encerrado_em timestamptz,
  reaberturas int NOT NULL DEFAULT 0,
  pausado_desde timestamptz,
  pausado_min int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chamados_setor_status ON public.chamados (setor_id, status);
CREATE INDEX chamados_solicitante ON public.chamados (solicitante_id);

CREATE TABLE public.chamado_interacoes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), chamado_id uuid NOT NULL REFERENCES public.chamados(id), autor_id uuid NOT NULL DEFAULT auth.uid(), autor_nome text, texto text NOT NULL CHECK (length(trim(texto)) > 0), interna boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.chamado_historico (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), chamado_id uuid NOT NULL REFERENCES public.chamados(id), usuario_id uuid, de text, para text NOT NULL, motivo text, created_at timestamptz NOT NULL DEFAULT now());

-- Quem atende um setor: admin, gerente geral ou membro da equipe do setor.
CREATE OR REPLACE FUNCTION public.chamado_atende(_u uuid, _setor uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.has_role(_u,'admin') OR public.has_role(_u,'gerente_geral') OR EXISTS (SELECT 1 FROM chamado_membros WHERE user_id=_u AND setor_id=_setor)
$$;
CREATE OR REPLACE FUNCTION public.chamado_config_pode(_u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.has_role(_u,'admin') OR public.has_role(_u,'gerente_geral')
$$;
CREATE OR REPLACE FUNCTION public.chamado_interno(_u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM user_roles WHERE user_id=_u AND role IN ('admin','gestor','fiscal','analista','gerente_geral'))
$$;
REVOKE ALL ON FUNCTION public.chamado_atende(uuid,uuid), public.chamado_config_pode(uuid), public.chamado_interno(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chamado_atende(uuid,uuid), public.chamado_config_pode(uuid), public.chamado_interno(uuid) TO authenticated;

GRANT SELECT, INSERT, UPDATE ON public.chamado_setores, public.chamado_servicos, public.chamado_itens, public.chamado_sla TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.chamado_membros TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.chamados TO authenticated;
GRANT SELECT, INSERT ON public.chamado_interacoes TO authenticated;
GRANT SELECT ON public.chamado_historico TO authenticated;
GRANT ALL ON public.chamado_setores, public.chamado_servicos, public.chamado_itens, public.chamado_sla, public.chamado_membros, public.chamados, public.chamado_interacoes, public.chamado_historico TO service_role;

ALTER TABLE public.chamado_setores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chamado_servicos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chamado_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chamado_sla ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chamado_membros ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chamados ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chamado_interacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chamado_historico ENABLE ROW LEVEL SECURITY;

CREATE POLICY ler ON public.chamado_setores FOR SELECT TO authenticated USING ((SELECT public.chamado_interno(auth.uid())));
CREATE POLICY gravar ON public.chamado_setores FOR INSERT TO authenticated WITH CHECK ((SELECT public.chamado_config_pode(auth.uid())));
CREATE POLICY editar ON public.chamado_setores FOR UPDATE TO authenticated USING ((SELECT public.chamado_config_pode(auth.uid())));
CREATE POLICY ler ON public.chamado_servicos FOR SELECT TO authenticated USING ((SELECT public.chamado_interno(auth.uid())));
CREATE POLICY gravar ON public.chamado_servicos FOR INSERT TO authenticated WITH CHECK ((SELECT public.chamado_config_pode(auth.uid())));
CREATE POLICY editar ON public.chamado_servicos FOR UPDATE TO authenticated USING ((SELECT public.chamado_config_pode(auth.uid())));
CREATE POLICY ler ON public.chamado_itens FOR SELECT TO authenticated USING ((SELECT public.chamado_interno(auth.uid())));
CREATE POLICY gravar ON public.chamado_itens FOR INSERT TO authenticated WITH CHECK ((SELECT public.chamado_config_pode(auth.uid())));
CREATE POLICY editar ON public.chamado_itens FOR UPDATE TO authenticated USING ((SELECT public.chamado_config_pode(auth.uid())));
CREATE POLICY ler ON public.chamado_sla FOR SELECT TO authenticated USING ((SELECT public.chamado_interno(auth.uid())));
CREATE POLICY gravar ON public.chamado_sla FOR INSERT TO authenticated WITH CHECK ((SELECT public.chamado_config_pode(auth.uid())));
CREATE POLICY editar ON public.chamado_sla FOR UPDATE TO authenticated USING ((SELECT public.chamado_config_pode(auth.uid())));
CREATE POLICY ler ON public.chamado_membros FOR SELECT TO authenticated USING ((SELECT public.chamado_interno(auth.uid())));
CREATE POLICY gravar ON public.chamado_membros FOR INSERT TO authenticated WITH CHECK ((SELECT public.chamado_config_pode(auth.uid())));
CREATE POLICY apagar ON public.chamado_membros FOR DELETE TO authenticated USING ((SELECT public.chamado_config_pode(auth.uid())));

CREATE POLICY ler ON public.chamados FOR SELECT TO authenticated USING (solicitante_id = auth.uid() OR public.chamado_atende(auth.uid(), setor_id));
CREATE POLICY abrir ON public.chamados FOR INSERT TO authenticated WITH CHECK (solicitante_id = auth.uid() AND (SELECT public.chamado_interno(auth.uid())) AND status = 'aberto');
CREATE POLICY atender ON public.chamados FOR UPDATE TO authenticated USING (public.chamado_atende(auth.uid(), setor_id));
CREATE POLICY ler ON public.chamado_interacoes FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM chamados c WHERE c.id = chamado_id AND (public.chamado_atende(auth.uid(), c.setor_id) OR (c.solicitante_id = auth.uid() AND NOT interna))));
CREATE POLICY escrever ON public.chamado_interacoes FOR INSERT TO authenticated WITH CHECK (autor_id = auth.uid() AND EXISTS (SELECT 1 FROM chamados c WHERE c.id = chamado_id AND (public.chamado_atende(auth.uid(), c.setor_id) OR (c.solicitante_id = auth.uid() AND NOT interna))));
CREATE POLICY ler ON public.chamado_historico FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM chamados c WHERE c.id = chamado_id AND (c.solicitante_id = auth.uid() OR public.chamado_atende(auth.uid(), c.setor_id))));

-- Abertura: bloqueia duplicidade em 24h (mesmo solicitante, serviço/item e título) e grava o histórico inicial.
CREATE OR REPLACE FUNCTION public.chamados_antes() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM chamados c WHERE c.solicitante_id = NEW.solicitante_id AND c.servico_id = NEW.servico_id
      AND c.item_id IS NOT DISTINCT FROM NEW.item_id AND public.nome_norm(c.titulo) = public.nome_norm(NEW.titulo)
      AND c.created_at > now() - interval '24 hours' AND c.status NOT IN ('cancelado')) THEN
      RAISE EXCEPTION 'Você já abriu um chamado igual nas últimas 24 horas.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM chamado_servicos s WHERE s.id = NEW.servico_id AND s.setor_id = NEW.setor_id) THEN
      RAISE EXCEPTION 'Serviço não pertence ao setor.';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND coalesce(current_setting('chamados.rpc', true),'') <> '1' THEN
    RAISE EXCEPTION 'Mude o status pela ação do chamado.';
  END IF;
  IF coalesce(current_setting('chamados.rpc', true),'') <> '1' AND (NEW.prazo_resposta <> OLD.prazo_resposta OR NEW.prazo_solucao <> OLD.prazo_solucao OR NEW.solicitante_id <> OLD.solicitante_id OR NEW.reaberturas <> OLD.reaberturas) THEN
    RAISE EXCEPTION 'Prazos e solicitante não podem ser alterados.';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER chamados_antes BEFORE INSERT OR UPDATE ON public.chamados FOR EACH ROW EXECUTE FUNCTION public.chamados_antes();

CREATE OR REPLACE FUNCTION public.chamados_depois() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO chamado_historico (chamado_id, usuario_id, de, para, motivo) VALUES (NEW.id, auth.uid(), NULL, NEW.status, 'Chamado aberto');
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO chamado_historico (chamado_id, usuario_id, de, para, motivo) VALUES (NEW.id, auth.uid(), OLD.status, NEW.status, nullif(current_setting('chamados.motivo', true),''));
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER chamados_depois AFTER INSERT OR UPDATE ON public.chamados FOR EACH ROW EXECUTE FUNCTION public.chamados_depois();

-- Primeira resposta pública do atendente conta como resposta (TPR).
CREATE OR REPLACE FUNCTION public.chamado_interacao_resposta() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT NEW.interna THEN
    UPDATE chamados SET respondido_em = now() WHERE id = NEW.chamado_id AND respondido_em IS NULL AND solicitante_id <> NEW.autor_id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER chamado_interacao_resposta AFTER INSERT ON public.chamado_interacoes FOR EACH ROW EXECUTE FUNCTION public.chamado_interacao_resposta();

-- Mudança de status (regras espelhadas em src/lib/chamados.ts).
CREATE OR REPLACE FUNCTION public.chamado_mudar_status(_id uuid, _para text, _motivo text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c chamados; atende boolean; dono boolean; pausa int := 0; ok boolean := false;
BEGIN
  SELECT * INTO c FROM chamados WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Chamado não encontrado'; END IF;
  atende := public.chamado_atende(auth.uid(), c.setor_id);
  dono := c.solicitante_id = auth.uid();
  IF NOT (atende OR dono) THEN RAISE EXCEPTION 'Sem acesso a este chamado'; END IF;
  IF c.status = _para THEN RETURN c.status; END IF;

  IF atende THEN
    ok := CASE c.status
      WHEN 'aberto' THEN _para IN ('em_triagem','em_atendimento','aguardando_aprovacao','cancelado')
      WHEN 'reaberto' THEN _para IN ('em_triagem','em_atendimento','cancelado')
      WHEN 'em_triagem' THEN _para IN ('em_atendimento','aguardando_aprovacao','cancelado')
      WHEN 'aguardando_aprovacao' THEN _para IN ('em_atendimento','cancelado')
      WHEN 'em_atendimento' THEN _para IN ('aguardando_solicitante','aguardando_terceiro','resolvido','cancelado')
      WHEN 'aguardando_solicitante' THEN _para IN ('em_atendimento','resolvido','cancelado')
      WHEN 'aguardando_terceiro' THEN _para IN ('em_atendimento','resolvido','cancelado')
      ELSE false END;
  END IF;
  IF NOT ok AND dono THEN
    ok := (c.status IN ('aberto','em_triagem') AND _para = 'cancelado')
       OR (c.status = 'aguardando_solicitante' AND _para = 'em_atendimento')
       OR (c.status = 'resolvido' AND _para IN ('encerrado','reaberto'))
       OR (c.status = 'encerrado' AND _para = 'reaberto');
  END IF;
  IF NOT ok THEN RAISE EXCEPTION 'Mudança de % para % não é permitida.', c.status, _para; END IF;
  IF _para IN ('cancelado','reaberto','aguardando_terceiro') AND coalesce(trim(_motivo),'') = '' THEN RAISE EXCEPTION 'Informe o motivo.'; END IF;
  IF _para = 'reaberto' THEN
    IF c.reaberturas >= 1 THEN RAISE EXCEPTION 'O chamado já foi reaberto uma vez — abra um novo.'; END IF;
    IF coalesce(c.resolvido_em, c.encerrado_em) < now() - interval '15 days' THEN RAISE EXCEPTION 'Reabertura só até 15 dias após a solução — abra um novo.'; END IF;
  END IF;

  -- Pausa do SLA: aguardando solicitante/terceiro; teto de 5 dias (7.200 min) somados.
  IF c.pausado_desde IS NOT NULL AND _para NOT IN ('aguardando_solicitante','aguardando_terceiro') THEN
    pausa := LEAST(GREATEST(0, floor(extract(epoch FROM now() - c.pausado_desde) / 60))::int, 7200 - c.pausado_min);
  END IF;

  PERFORM set_config('chamados.rpc', '1', true);
  PERFORM set_config('chamados.motivo', coalesce(_motivo,''), true);
  UPDATE chamados SET
    status = _para,
    atendente_id = CASE WHEN atende AND atendente_id IS NULL AND _para = 'em_atendimento' THEN auth.uid() ELSE atendente_id END,
    respondido_em = CASE WHEN respondido_em IS NULL AND atende THEN now() ELSE respondido_em END,
    resolvido_em = CASE WHEN _para = 'resolvido' THEN now() WHEN _para = 'reaberto' THEN NULL ELSE resolvido_em END,
    encerrado_em = CASE WHEN _para IN ('encerrado','cancelado') THEN now() WHEN _para = 'reaberto' THEN NULL ELSE encerrado_em END,
    reaberturas = reaberturas + CASE WHEN _para = 'reaberto' THEN 1 ELSE 0 END,
    pausado_desde = CASE WHEN _para IN ('aguardando_solicitante','aguardando_terceiro') THEN coalesce(pausado_desde, now()) ELSE NULL END,
    pausado_min = pausado_min + pausa,
    prazo_solucao = prazo_solucao + make_interval(mins => pausa)
  WHERE id = _id;
  PERFORM set_config('chamados.rpc', '', true);
  RETURN _para;
END $$;
REVOKE ALL ON FUNCTION public.chamado_mudar_status(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chamado_mudar_status(uuid,text,text) TO authenticated;

-- Encerramento automático: resolvido há 3 dias úteis sem retorno do solicitante.
CREATE OR REPLACE FUNCTION public.chamados_encerrar_automatico() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n int;
BEGIN
  PERFORM set_config('chamados.rpc', '1', true);
  PERFORM set_config('chamados.motivo', 'Encerrado automaticamente após 3 dias úteis sem retorno', true);
  UPDATE chamados c SET status = 'encerrado', encerrado_em = now()
  WHERE c.status = 'resolvido' AND c.resolvido_em IS NOT NULL
    AND (SELECT count(*) FROM generate_series(c.resolvido_em::date + 1, current_date, interval '1 day') d WHERE extract(isodow FROM d) < 6) >= 3;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.chamados_encerrar_automatico() FROM PUBLIC, anon, authenticated;

-- Catálogo inicial e SLA padrão sugerido (horas úteis), editáveis na configuração.
INSERT INTO public.chamado_setores (nome, ordem) VALUES ('TI',1),('Manutenção',2),('RH',3),('Financeiro',4),('Operação',5);
INSERT INTO public.chamado_servicos (setor_id, nome) SELECT s.id, v.nome FROM public.chamado_setores s JOIN (VALUES
 ('TI','Acesso e senha'),('TI','Equipamento'),('TI','Sistemas'),('TI','Rede e internet'),('TI','Melhoria de sistema'),
 ('Manutenção','Veículo'),('Manutenção','Predial'),('Manutenção','Ferramentas e equipamentos'),
 ('RH','Folha e ponto'),('RH','Benefícios'),('RH','Documentos e declarações'),
 ('Financeiro','Pagamentos'),('Financeiro','Reembolso'),('Financeiro','Notas fiscais'),
 ('Operação','Escala'),('Operação','Frota'),('Operação','Atendimento ao cliente')) v(setor, nome) ON v.setor = s.nome;
INSERT INTO public.chamado_itens (servico_id, nome) SELECT sv.id, v.item FROM public.chamado_servicos sv JOIN public.chamado_setores s ON s.id = sv.setor_id JOIN (VALUES
 ('TI','Acesso e senha','Criar acesso'),('TI','Acesso e senha','Redefinir senha'),('TI','Acesso e senha','Liberar permissão'),
 ('TI','Equipamento','Computador / notebook'),('TI','Equipamento','Impressora'),('TI','Equipamento','Celular'),
 ('TI','Sistemas','Erro no sistema'),('TI','Sistemas','Dúvida de uso'),('TI','Rede e internet','Sem conexão'),('TI','Melhoria de sistema','Nova funcionalidade'),
 ('Manutenção','Veículo','Corretiva'),('Manutenção','Veículo','Preventiva'),('Manutenção','Predial','Elétrica'),('Manutenção','Predial','Hidráulica'),('Manutenção','Ferramentas e equipamentos','Reparo'),
 ('RH','Folha e ponto','Ajuste de ponto'),('RH','Folha e ponto','Divergência na folha'),('RH','Benefícios','Vale-transporte'),('RH','Benefícios','Plano de saúde'),('RH','Documentos e declarações','Declaração'),
 ('Financeiro','Pagamentos','Pagamento a fornecedor'),('Financeiro','Reembolso','Reembolso de despesa'),('Financeiro','Notas fiscais','Lançamento de NF'),
 ('Operação','Escala','Troca de escala'),('Operação','Frota','Veículo indisponível'),('Operação','Atendimento ao cliente','Reclamação do cliente')) v(setor, servico, item) ON v.setor = s.nome AND v.servico = sv.nome;
INSERT INTO public.chamado_sla (setor_id, prioridade, tpr_horas, tmr_horas) SELECT s.id, p.pr, p.tpr, p.tmr FROM public.chamado_setores s CROSS JOIN (VALUES ('P1',1,4),('P2',2,8),('P3',4,24),('P4',8,40)) p(pr,tpr,tmr);