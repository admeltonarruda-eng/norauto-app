-- ---------- Perfil motorista e acesso por QR ----------
CREATE OR REPLACE FUNCTION public.e_motorista(_u uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _u AND role::text = 'motorista')
$$;
REVOKE ALL ON FUNCTION public.e_motorista(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.e_motorista(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.veiculo_qr_ok(_u uuid, _filial uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (public.sgg_pode(_u) OR public.e_motorista(_u))
     AND (public.ve_tudo(_u) OR (_filial IS NOT NULL AND _filial IN (SELECT public.filiais_permitidas(_u))))
$$;
REVOKE ALL ON FUNCTION public.veiculo_qr_ok(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.veiculo_qr_ok(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.placa_norm(_p text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$ SELECT upper(regexp_replace(coalesce(_p, ''), '[^A-Za-z0-9]', '', 'g')) $$;

CREATE OR REPLACE FUNCTION public.veiculo_qr(_placa text)
RETURNS TABLE (id uuid, placa text, modelo text, km_atual integer, filial text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT v.id, v.placa, v.modelo, v.km_atual, f.nome
    FROM public.manut_veiculos v LEFT JOIN public.filiais f ON f.id = v.filial_id
   WHERE public.placa_norm(v.placa) = public.placa_norm(_placa) AND v.ativo
     AND public.veiculo_qr_ok(auth.uid(), v.filial_id)
   LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.veiculo_qr(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.veiculo_qr(text) TO authenticated;

-- ---------- Abastecimento lançado pelo motorista (3 fotos) ----------
ALTER TABLE public.frota_abastecimentos
  ADD COLUMN IF NOT EXISTS lancado_por uuid,
  ADD COLUMN IF NOT EXISTS foto_bomba text,
  ADD COLUMN IF NOT EXISTS foto_hodometro text,
  ADD COLUMN IF NOT EXISTS foto_cupom text;
CREATE INDEX IF NOT EXISTS frota_abastecimentos_lancado_por ON public.frota_abastecimentos (lancado_por, data DESC);
CREATE POLICY frota_abastecimentos_proprio_ver ON public.frota_abastecimentos
  FOR SELECT TO authenticated USING (lancado_por = auth.uid());

CREATE OR REPLACE FUNCTION public.motorista_lancar_abastecimento(
  _placa text, _data date, _litros numeric, _valor numeric, _km integer, _combustivel text, _posto text, _fotos text[]
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _u uuid := auth.uid();
  v record;
  _hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  _nome text;
  _id uuid;
  f text;
BEGIN
  IF _u IS NULL THEN RAISE EXCEPTION 'Entre com seu usuário para lançar o abastecimento.'; END IF;
  IF NOT (public.sgg_pode(_u) OR public.e_motorista(_u)) THEN RAISE EXCEPTION 'Seu usuário não está liberado para lançar abastecimento.'; END IF;
  SELECT mv.id, mv.placa, mv.filial_id, mv.km_atual INTO v FROM public.manut_veiculos mv
   WHERE public.placa_norm(mv.placa) = public.placa_norm(_placa) AND mv.ativo AND public.veiculo_qr_ok(_u, mv.filial_id) LIMIT 1;
  IF v.id IS NULL THEN RAISE EXCEPTION 'Veículo não encontrado ou não liberado para você.'; END IF;
  IF _fotos IS NULL OR coalesce(array_length(_fotos, 1), 0) <> 3 THEN RAISE EXCEPTION 'Envie as 3 fotos: bomba, hodômetro e cupom.'; END IF;
  FOREACH f IN ARRAY _fotos LOOP
    IF f IS NULL OR f = '' OR f NOT LIKE _u::text || '/%' THEN RAISE EXCEPTION 'Envie as 3 fotos: bomba, hodômetro e cupom.'; END IF;
  END LOOP;
  IF _litros IS NULL OR _litros <= 0 OR _litros > 2000 THEN RAISE EXCEPTION 'Informe os litros abastecidos.'; END IF;
  IF _valor IS NULL OR _valor <= 0 THEN RAISE EXCEPTION 'Informe o valor total pago.'; END IF;
  IF _km IS NULL OR _km <= 0 THEN RAISE EXCEPTION 'Informe o km do hodômetro.'; END IF;
  IF _km < coalesce(v.km_atual, 0) THEN
    RAISE EXCEPTION 'O km informado (%) é menor que o último registrado para o veículo (%). Confira o hodômetro.', _km, v.km_atual;
  END IF;
  IF _data IS NULL OR _data > _hoje OR _data < _hoje - 3 THEN RAISE EXCEPTION 'A data deve ser de hoje ou dos últimos 3 dias.'; END IF;
  IF EXISTS (SELECT 1 FROM public.frota_abastecimentos a WHERE a.veiculo_id = v.id AND a.data = _data AND a.litros = round(_litros, 2) AND a.origem = 'motorista_qr') THEN
    RAISE EXCEPTION 'Este abastecimento já foi lançado.';
  END IF;
  SELECT coalesce(nullif(p.full_name, ''), p.email) INTO _nome FROM public.profiles p WHERE p.id = _u;
  INSERT INTO public.frota_abastecimentos (origem, origem_id, veiculo_id, filial_id, placa, data, litros, valor_total, km, combustivel, posto, motorista, lancado_por, foto_bomba, foto_hodometro, foto_cupom)
  VALUES ('motorista_qr', gen_random_uuid()::text, v.id, v.filial_id, v.placa, _data, round(_litros, 2), round(_valor, 2), _km, upper(nullif(trim(_combustivel), '')), nullif(trim(_posto), ''), _nome, _u, _fotos[1], _fotos[2], _fotos[3])
  RETURNING id INTO _id;
  UPDATE public.manut_veiculos SET km_atual = _km, km_atualizado_em = _hoje WHERE id = v.id AND km_atual < _km;
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.motorista_lancar_abastecimento(text, date, numeric, numeric, integer, text, text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.motorista_lancar_abastecimento(text, date, numeric, numeric, integer, text, text, text[]) TO authenticated;

-- ---------- Esteira de manutenção ----------
CREATE TABLE public.manut_etapas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  ordem integer NOT NULL DEFAULT 100,
  tipo text NOT NULL DEFAULT 'normal' CHECK (tipo IN ('inicial', 'normal', 'final', 'cancelada')),
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX manut_etapas_nome ON public.manut_etapas (lower(nome));
GRANT SELECT, INSERT, UPDATE ON public.manut_etapas TO authenticated;
GRANT ALL ON public.manut_etapas TO service_role;
ALTER TABLE public.manut_etapas ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_etapas_ver ON public.manut_etapas FOR SELECT TO authenticated USING (public.sgg_pode(auth.uid()) OR public.e_motorista(auth.uid()));
CREATE POLICY manut_etapas_incluir ON public.manut_etapas FOR INSERT TO authenticated WITH CHECK (public.frota_pode_editar(auth.uid()));
CREATE POLICY manut_etapas_editar ON public.manut_etapas FOR UPDATE TO authenticated USING (public.frota_pode_editar(auth.uid())) WITH CHECK (public.frota_pode_editar(auth.uid()));

INSERT INTO public.manut_etapas (nome, ordem, tipo) VALUES
  ('Solicitada', 10, 'inicial'),
  ('Agendada', 20, 'normal'),
  ('Em manutenção', 30, 'normal'),
  ('Cotação', 40, 'normal'),
  ('Aguardando peça', 50, 'normal'),
  ('Concluída', 90, 'final'),
  ('Cancelada', 99, 'cancelada');

CREATE TABLE public.manut_solicitacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero bigint GENERATED ALWAYS AS IDENTITY,
  veiculo_id uuid NOT NULL REFERENCES public.manut_veiculos(id),
  placa text NOT NULL,
  filial_id uuid REFERENCES public.filiais(id),
  solicitante uuid,
  solicitante_nome text,
  descricao text NOT NULL,
  categoria text NOT NULL DEFAULT 'Outro',
  km integer,
  foto text,
  etapa_id uuid NOT NULL REFERENCES public.manut_etapas(id),
  prioridade text NOT NULL DEFAULT 'normal' CHECK (prioridade IN ('baixa', 'normal', 'alta', 'urgente')),
  data_agendada date,
  oficina text,
  responsavel text,
  os_id uuid REFERENCES public.manut_os(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  concluida_em timestamptz
);
CREATE INDEX manut_solicitacoes_etapa ON public.manut_solicitacoes (etapa_id, created_at);
CREATE INDEX manut_solicitacoes_veiculo ON public.manut_solicitacoes (veiculo_id, created_at DESC);
CREATE INDEX manut_solicitacoes_solicitante ON public.manut_solicitacoes (solicitante, created_at DESC);
GRANT SELECT, UPDATE ON public.manut_solicitacoes TO authenticated;
GRANT ALL ON public.manut_solicitacoes TO service_role;
ALTER TABLE public.manut_solicitacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_solicitacoes_ver ON public.manut_solicitacoes FOR SELECT TO authenticated
  USING (solicitante = auth.uid() OR (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id)));
CREATE POLICY manut_solicitacoes_editar ON public.manut_solicitacoes FOR UPDATE TO authenticated
  USING (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id))
  WITH CHECK (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id));

CREATE TABLE public.manut_solicitacao_historico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  solicitacao_id uuid NOT NULL REFERENCES public.manut_solicitacoes(id) ON DELETE CASCADE,
  acao text NOT NULL,
  de_etapa text,
  para_etapa text,
  nota text,
  autor uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX manut_solicitacao_historico_sol ON public.manut_solicitacao_historico (solicitacao_id, created_at);
GRANT SELECT ON public.manut_solicitacao_historico TO authenticated;
GRANT ALL ON public.manut_solicitacao_historico TO service_role;
ALTER TABLE public.manut_solicitacao_historico ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_solicitacao_historico_ver ON public.manut_solicitacao_historico FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_solicitacoes s WHERE s.id = solicitacao_id));

-- Etapas fixas (Solicitada/Concluída/Cancelada) só podem ser renomeadas; etapa com cartões não pode ser desativada; novas etapas são sempre intermediárias.
CREATE OR REPLACE FUNCTION public.tg_manut_etapas_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN NEW.tipo := 'normal'; RETURN NEW; END IF;
  IF OLD.tipo <> 'normal' AND (NEW.tipo <> OLD.tipo OR NOT NEW.ativo) THEN
    RAISE EXCEPTION 'As etapas Solicitada, Concluída e Cancelada são fixas (podem só ser renomeadas).';
  END IF;
  IF NEW.tipo <> OLD.tipo THEN NEW.tipo := OLD.tipo; END IF;
  IF OLD.ativo AND NOT NEW.ativo AND EXISTS (SELECT 1 FROM public.manut_solicitacoes s WHERE s.etapa_id = OLD.id) THEN
    RAISE EXCEPTION 'Mova os cartões desta etapa antes de desativá-la.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER manut_etapas_guard BEFORE INSERT OR UPDATE ON public.manut_etapas FOR EACH ROW EXECUTE FUNCTION public.tg_manut_etapas_guard();

-- Etapa só muda pela esteira (RPC); dados de origem não mudam; agenda/oficina ficam no histórico.
CREATE OR REPLACE FUNCTION public.tg_manut_solicitacao_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.etapa_id IS DISTINCT FROM OLD.etapa_id AND coalesce(current_setting('app.manut_mover', true), '') <> '1' THEN
    RAISE EXCEPTION 'Use a esteira para mudar a etapa.';
  END IF;
  NEW.veiculo_id := OLD.veiculo_id; NEW.placa := OLD.placa; NEW.filial_id := OLD.filial_id;
  NEW.solicitante := OLD.solicitante; NEW.solicitante_nome := OLD.solicitante_nome; NEW.created_at := OLD.created_at;
  NEW.descricao := OLD.descricao; NEW.foto := OLD.foto;
  NEW.updated_at := now();
  IF NEW.data_agendada IS DISTINCT FROM OLD.data_agendada OR NEW.oficina IS DISTINCT FROM OLD.oficina
     OR NEW.responsavel IS DISTINCT FROM OLD.responsavel OR NEW.prioridade IS DISTINCT FROM OLD.prioridade OR NEW.os_id IS DISTINCT FROM OLD.os_id THEN
    INSERT INTO public.manut_solicitacao_historico (solicitacao_id, acao, nota, autor)
    VALUES (NEW.id, 'dados', concat_ws(' · ',
      CASE WHEN NEW.data_agendada IS DISTINCT FROM OLD.data_agendada THEN 'Agendamento: ' || coalesce(to_char(NEW.data_agendada, 'DD/MM/YYYY'), 'sem data') END,
      CASE WHEN NEW.oficina IS DISTINCT FROM OLD.oficina THEN 'Oficina: ' || coalesce(NEW.oficina, '—') END,
      CASE WHEN NEW.responsavel IS DISTINCT FROM OLD.responsavel THEN 'Responsável: ' || coalesce(NEW.responsavel, '—') END,
      CASE WHEN NEW.prioridade IS DISTINCT FROM OLD.prioridade THEN 'Prioridade: ' || NEW.prioridade END,
      CASE WHEN NEW.os_id IS DISTINCT FROM OLD.os_id THEN CASE WHEN NEW.os_id IS NULL THEN 'O.S. desvinculada' ELSE 'O.S. vinculada' END END), auth.uid());
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER manut_solicitacao_guard BEFORE UPDATE ON public.manut_solicitacoes FOR EACH ROW EXECUTE FUNCTION public.tg_manut_solicitacao_guard();

CREATE OR REPLACE FUNCTION public.motorista_solicitar_manutencao(_placa text, _descricao text, _categoria text, _km integer, _foto text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _u uuid := auth.uid(); v record; _etapa uuid; _nome text; _id uuid;
BEGIN
  IF _u IS NULL THEN RAISE EXCEPTION 'Entre com seu usuário para solicitar manutenção.'; END IF;
  IF NOT (public.sgg_pode(_u) OR public.e_motorista(_u)) THEN RAISE EXCEPTION 'Seu usuário não está liberado para solicitar manutenção.'; END IF;
  SELECT mv.id, mv.placa, mv.filial_id, mv.km_atual INTO v FROM public.manut_veiculos mv
   WHERE public.placa_norm(mv.placa) = public.placa_norm(_placa) AND mv.ativo AND public.veiculo_qr_ok(_u, mv.filial_id) LIMIT 1;
  IF v.id IS NULL THEN RAISE EXCEPTION 'Veículo não encontrado ou não liberado para você.'; END IF;
  IF length(trim(coalesce(_descricao, ''))) < 5 THEN RAISE EXCEPTION 'Descreva o problema (mínimo 5 letras).'; END IF;
  IF _foto IS NOT NULL AND _foto <> '' AND _foto NOT LIKE _u::text || '/%' THEN RAISE EXCEPTION 'Foto inválida.'; END IF;
  SELECT id INTO _etapa FROM public.manut_etapas WHERE tipo = 'inicial' AND ativo ORDER BY ordem LIMIT 1;
  SELECT coalesce(nullif(p.full_name, ''), p.email) INTO _nome FROM public.profiles p WHERE p.id = _u;
  INSERT INTO public.manut_solicitacoes (veiculo_id, placa, filial_id, solicitante, solicitante_nome, descricao, categoria, km, foto, etapa_id)
  VALUES (v.id, v.placa, v.filial_id, _u, _nome, trim(_descricao), coalesce(nullif(trim(_categoria), ''), 'Outro'), _km, nullif(_foto, ''), _etapa)
  RETURNING id INTO _id;
  INSERT INTO public.manut_solicitacao_historico (solicitacao_id, acao, para_etapa, autor) SELECT _id, 'criada', nome, _u FROM public.manut_etapas WHERE id = _etapa;
  IF _km IS NOT NULL AND _km > coalesce(v.km_atual, 0) THEN
    UPDATE public.manut_veiculos SET km_atual = _km, km_atualizado_em = (now() AT TIME ZONE 'America/Sao_Paulo')::date WHERE id = v.id;
  END IF;
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.motorista_solicitar_manutencao(text, text, text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.motorista_solicitar_manutencao(text, text, text, integer, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.manut_mover_solicitacao(_id uuid, _etapa uuid, _nota text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _u uuid := auth.uid(); s record; de record; para record;
BEGIN
  IF NOT public.sgg_pode(_u) THEN RAISE EXCEPTION 'Sem permissão para mover cartões da esteira.'; END IF;
  SELECT * INTO s FROM public.manut_solicitacoes WHERE id = _id;
  IF s.id IS NULL OR NOT public.filial_visivel(_u, s.filial_id) THEN RAISE EXCEPTION 'Solicitação não encontrada ou sem acesso.'; END IF;
  SELECT * INTO de FROM public.manut_etapas WHERE id = s.etapa_id;
  SELECT * INTO para FROM public.manut_etapas WHERE id = _etapa AND ativo;
  IF para.id IS NULL THEN RAISE EXCEPTION 'Etapa inválida.'; END IF;
  IF para.id = de.id THEN RETURN; END IF;
  IF para.tipo = 'cancelada' AND length(trim(coalesce(_nota, ''))) < 3 THEN RAISE EXCEPTION 'Informe o motivo do cancelamento.'; END IF;
  IF de.tipo IN ('final', 'cancelada') AND length(trim(coalesce(_nota, ''))) < 3 THEN RAISE EXCEPTION 'Reabrir uma solicitação encerrada exige o motivo.'; END IF;
  PERFORM set_config('app.manut_mover', '1', true);
  UPDATE public.manut_solicitacoes SET etapa_id = para.id, concluida_em = CASE WHEN para.tipo IN ('final', 'cancelada') THEN now() ELSE NULL END WHERE id = _id;
  PERFORM set_config('app.manut_mover', '', true);
  INSERT INTO public.manut_solicitacao_historico (solicitacao_id, acao, de_etapa, para_etapa, nota, autor)
  VALUES (_id, 'etapa', de.nome, para.nome, nullif(trim(coalesce(_nota, '')), ''), _u);
END $$;
REVOKE ALL ON FUNCTION public.manut_mover_solicitacao(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manut_mover_solicitacao(uuid, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.manut_nota_solicitacao(_id uuid, _nota text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _u uuid := auth.uid(); s record;
BEGIN
  SELECT * INTO s FROM public.manut_solicitacoes WHERE id = _id;
  IF s.id IS NULL OR NOT (s.solicitante = _u OR (public.sgg_pode(_u) AND public.filial_visivel(_u, s.filial_id))) THEN
    RAISE EXCEPTION 'Solicitação não encontrada ou sem acesso.';
  END IF;
  IF length(trim(coalesce(_nota, ''))) < 2 THEN RAISE EXCEPTION 'Escreva a observação.'; END IF;
  INSERT INTO public.manut_solicitacao_historico (solicitacao_id, acao, nota, autor) VALUES (_id, 'nota', trim(_nota), _u);
END $$;
REVOKE ALL ON FUNCTION public.manut_nota_solicitacao(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manut_nota_solicitacao(uuid, text) TO authenticated;

-- ---------- Fotos de evidência (bucket privado frota-evidencias, pasta = usuário) ----------
CREATE POLICY frota_evidencias_enviar ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'frota-evidencias' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY frota_evidencias_ver ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'frota-evidencias' AND ((storage.foldername(name))[1] = auth.uid()::text OR public.sgg_pode(auth.uid())));