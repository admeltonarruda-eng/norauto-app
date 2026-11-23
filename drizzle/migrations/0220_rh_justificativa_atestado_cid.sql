ALTER TABLE public.rh_ponto_justificativas
  ADD COLUMN anexo_nome text, ADD COLUMN anexo_tipo text, ADD COLUMN anexo_sha256 text,
  ADD COLUMN atestado_data date, ADD COLUMN atestado_dias integer CHECK (atestado_dias IS NULL OR atestado_dias BETWEEN 0 AND 365),
  ADD COLUMN cid_codigo text CHECK (cid_codigo IS NULL OR cid_codigo ~ '^[A-Z][0-9]{2}(\.[0-9A-Z])?$'), ADD COLUMN cid_descricao text,
  ADD COLUMN cid_autorizado boolean NOT NULL DEFAULT false;
ALTER TABLE public.rh_ponto_justificativas ADD CONSTRAINT rh_just_cid_consentido CHECK (cid_codigo IS NULL OR cid_autorizado);
CREATE OR REPLACE FUNCTION public.rh_just_guarda() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Justificativa de ponto não pode ser apagada.'; END IF;
  IF TG_OP='UPDATE' THEN
    IF OLD.status IN ('validada','recusada') THEN RAISE EXCEPTION 'Justificativa concluída não pode ser alterada.'; END IF;
    IF NEW.colaborador_id<>OLD.colaborador_id OR NEW.data<>OLD.data OR NEW.tipo<>OLD.tipo OR NEW.horarios<>OLD.horarios OR NEW.motivo<>OLD.motivo
       OR NEW.conteudo_hash<>OLD.conteudo_hash OR NEW.colab_assinatura<>OLD.colab_assinatura OR NEW.anexo_path IS DISTINCT FROM OLD.anexo_path
       OR NEW.anexo_sha256 IS DISTINCT FROM OLD.anexo_sha256 OR NEW.atestado_data IS DISTINCT FROM OLD.atestado_data OR NEW.atestado_dias IS DISTINCT FROM OLD.atestado_dias
       OR NEW.cid_codigo IS DISTINCT FROM OLD.cid_codigo OR NEW.cid_autorizado IS DISTINCT FROM OLD.cid_autorizado THEN
      RAISE EXCEPTION 'O conteúdo assinado não pode ser alterado; faça uma nova justificativa.'; END IF;
    IF NOT ((OLD.status='aguardando_gestor' AND NEW.status IN ('aguardando_rh','devolvida')) OR (OLD.status='aguardando_rh' AND NEW.status IN ('validada','recusada'))) THEN
      RAISE EXCEPTION 'Etapa inválida.'; END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.rh_just_guarda() FROM PUBLIC, anon, authenticated;