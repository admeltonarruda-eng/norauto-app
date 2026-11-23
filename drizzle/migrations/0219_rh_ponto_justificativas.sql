CREATE TABLE public.rh_ponto_justificativas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  colaborador_id uuid NOT NULL REFERENCES public.sgg_colaboradores(id),
  filial_id uuid,
  usuario_id uuid NOT NULL,
  data date NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('marcacao_errada','esquecimento','falta','atestado','servico_externo')),
  horarios jsonb NOT NULL DEFAULT '[]'::jsonb,
  motivo text NOT NULL,
  anexo_path text,
  status text NOT NULL DEFAULT 'aguardando_gestor' CHECK (status IN ('aguardando_gestor','devolvida','aguardando_rh','validada','recusada')),
  conteudo_hash text NOT NULL,
  colab_nome text NOT NULL, colab_assinatura text NOT NULL, colab_assinado_em timestamptz NOT NULL DEFAULT now(), colab_ip text,
  gestor_id uuid, gestor_nome text, gestor_assinatura text, gestor_assinado_em timestamptz, gestor_motivo text,
  rh_id uuid, rh_nome text, rh_em timestamptz, rh_motivo text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rh_ponto_just_colab ON public.rh_ponto_justificativas(colaborador_id, data);
CREATE INDEX rh_ponto_just_status ON public.rh_ponto_justificativas(status, filial_id);
CREATE TABLE public.rh_ponto_justificativa_historico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  justificativa_id uuid NOT NULL REFERENCES public.rh_ponto_justificativas(id),
  etapa text NOT NULL, usuario_id uuid, nome text, motivo text,
  ocorrido_em timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.rh_ponto_justificativas, public.rh_ponto_justificativa_historico TO authenticated;
GRANT ALL ON public.rh_ponto_justificativas, public.rh_ponto_justificativa_historico TO service_role;
ALTER TABLE public.rh_ponto_justificativas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rh_ponto_justificativa_historico ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.rh_just_pode_ver(_u uuid, _colab uuid, _filial uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS (SELECT 1 FROM public.rh_ponto_vinculos v WHERE v.usuario_id=_u AND v.colaborador_id=_colab)
    OR public.tem_permissao(_u,'folha','aprovar')
    OR ((public.has_role(_u,'gestor') OR public.has_role(_u,'gerente_geral') OR public.has_role(_u,'admin')) AND _filial IS NOT NULL AND public.filial_visivel(_u,_filial))
$$;
REVOKE ALL ON FUNCTION public.rh_just_pode_ver(uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rh_just_pode_ver(uuid,uuid,uuid) TO authenticated, service_role;

CREATE POLICY rh_just_ler ON public.rh_ponto_justificativas FOR SELECT TO authenticated USING (public.rh_just_pode_ver((SELECT auth.uid()), colaborador_id, filial_id));
CREATE POLICY rh_just_hist_ler ON public.rh_ponto_justificativa_historico FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.rh_ponto_justificativas j WHERE j.id=justificativa_id));

CREATE FUNCTION public.rh_just_guarda() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Justificativa de ponto não pode ser apagada.'; END IF;
  IF TG_OP='UPDATE' THEN
    IF OLD.status IN ('validada','recusada') THEN RAISE EXCEPTION 'Justificativa concluída não pode ser alterada.'; END IF;
    IF NEW.colaborador_id<>OLD.colaborador_id OR NEW.data<>OLD.data OR NEW.tipo<>OLD.tipo OR NEW.horarios<>OLD.horarios OR NEW.motivo<>OLD.motivo
       OR NEW.conteudo_hash<>OLD.conteudo_hash OR NEW.colab_assinatura<>OLD.colab_assinatura OR NEW.anexo_path IS DISTINCT FROM OLD.anexo_path THEN
      RAISE EXCEPTION 'O conteúdo assinado não pode ser alterado; faça uma nova justificativa.'; END IF;
    IF NOT ((OLD.status='aguardando_gestor' AND NEW.status IN ('aguardando_rh','devolvida')) OR (OLD.status='aguardando_rh' AND NEW.status IN ('validada','recusada'))) THEN
      RAISE EXCEPTION 'Etapa inválida.'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tg_rh_just_guarda BEFORE UPDATE OR DELETE ON public.rh_ponto_justificativas FOR EACH ROW EXECUTE FUNCTION public.rh_just_guarda();
CREATE FUNCTION public.rh_just_hist_imutavel() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Histórico somente leitura.'; END $$;
CREATE TRIGGER tg_rh_just_hist_imutavel BEFORE UPDATE OR DELETE ON public.rh_ponto_justificativa_historico FOR EACH ROW EXECUTE FUNCTION public.rh_just_hist_imutavel();
REVOKE ALL ON FUNCTION public.rh_just_guarda(), public.rh_just_hist_imutavel() FROM PUBLIC, anon, authenticated;