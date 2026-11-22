CREATE OR REPLACE FUNCTION public.rp_gestor(_u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT public.has_role(_u,'admin') OR public.has_role(_u,'gerente_geral') $$;
CREATE OR REPLACE FUNCTION public.rp_filial_ve(_u uuid,_f uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT public.ve_tudo(_u) OR (_f IS NOT NULL AND _f IN (SELECT public.filiais_efetivas(_u))) $$;
REVOKE EXECUTE ON FUNCTION public.rp_gestor(uuid), public.rp_filial_ve(uuid,uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.rp_gestor(uuid), public.rp_filial_ve(uuid,uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.rp_touch() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN NEW.updated_at=now(); RETURN NEW; END $$;

CREATE TABLE public.rp_veiculo_parametros(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  veiculo_id uuid NOT NULL UNIQUE REFERENCES public.manut_veiculos(id) ON DELETE CASCADE,
  filial_id uuid, categoria text, combustivel_padrao text,
  capacidade_tanque_l numeric CHECK (capacidade_tanque_l IS NULL OR capacidade_tanque_l>0),
  consumo_homologado_km_l numeric CHECK (consumo_homologado_km_l IS NULL OR consumo_homologado_km_l>0),
  status text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo','manutencao','inativo')),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE public.rp_contratos_preco(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  posto_id uuid NOT NULL REFERENCES public.frota_postos(id) ON DELETE RESTRICT,
  filial_id uuid, produto text NOT NULL, preco_litro numeric NOT NULL CHECK (preco_litro>0),
  vigencia_inicio date NOT NULL, vigencia_fim date, forma_pagamento text, ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (vigencia_fim IS NULL OR vigencia_fim>=vigencia_inicio));

CREATE TABLE public.rp_precos_referencia(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  produto text NOT NULL, escopo text NOT NULL CHECK (escopo IN ('nacional','uf','cidade','posto')),
  uf text, cidade text, posto_id uuid REFERENCES public.frota_postos(id) ON DELETE RESTRICT,
  data_referencia date NOT NULL, preco_mediana numeric NOT NULL, preco_p10 numeric, preco_p90 numeric,
  amostra_n integer, fonte text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE public.rp_achados_catalogo(
  codigo text PRIMARY KEY, nome text NOT NULL,
  camada text NOT NULL CHECK (camada IN ('integridade','fisica','economica','temporal','comportamental')),
  severidade text NOT NULL CHECK (severidade IN ('baixa','media','alta','critica')),
  pontos integer NOT NULL DEFAULT 0, descricao_template text NOT NULL, bloqueio_duro boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE public.rp_motivos_taxonomia(
  codigo text PRIMARY KEY, descricao text NOT NULL,
  exige_anexo boolean NOT NULL DEFAULT false, exige_segundo_aprovador boolean NOT NULL DEFAULT false,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE public.rp_limites_aprovacao(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), filial_id uuid,
  valor_min numeric NOT NULL DEFAULT 0, valor_max numeric, perfil_aprovador text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (valor_max IS NULL OR valor_max>=valor_min));

CREATE TABLE public.rp_regras_config(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), filial_id uuid,
  chave text NOT NULL, valor jsonb NOT NULL, vigencia_inicio date NOT NULL DEFAULT current_date, vigencia_fim date,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE public.rp_features_snapshot(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  abastecimento_id uuid NOT NULL REFERENCES public.frota_abastecimentos(id) ON DELETE RESTRICT,
  filial_id uuid, engine_version text NOT NULL, payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE public.rp_avaliacoes(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  abastecimento_id uuid NOT NULL REFERENCES public.frota_abastecimentos(id) ON DELETE RESTRICT,
  filial_id uuid, engine_version text NOT NULL,
  decisao text NOT NULL CHECK (decisao IN ('aprovado','ressalva','retido','bloqueado')),
  score numeric NOT NULL, classe_risco text, confianca numeric, acao_requerida text, alcada text,
  prazo_sla_horas integer, bloqueia_custo boolean NOT NULL DEFAULT false,
  achados jsonb NOT NULL DEFAULT '[]', preco_referencia jsonb NOT NULL,
  features_snapshot_id uuid NOT NULL REFERENCES public.rp_features_snapshot(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE public.rp_decisoes_humanas(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  avaliacao_id uuid NOT NULL REFERENCES public.rp_avaliacoes(id) ON DELETE RESTRICT,
  filial_id uuid, usuario_id uuid NOT NULL DEFAULT auth.uid(),
  acao text NOT NULL CHECK (acao IN ('aprovar','aprovar_com_ressalva','rejeitar','solicitar_ajuste')),
  motivo_codigo text NOT NULL REFERENCES public.rp_motivos_taxonomia(codigo),
  comentario text, created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE public.rp_auditoria(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), entidade text NOT NULL, entidade_id text,
  filial_id uuid, acao text NOT NULL, valor_anterior jsonb, valor_novo jsonb,
  usuario_id uuid, created_at timestamptz NOT NULL DEFAULT now());

CREATE INDEX rp_avaliacoes_decisao_idx ON public.rp_avaliacoes(decisao, created_at);
CREATE INDEX rp_avaliacoes_abast_idx ON public.rp_avaliacoes(abastecimento_id, created_at DESC);
CREATE INDEX rp_snapshot_abast_idx ON public.rp_features_snapshot(abastecimento_id);
CREATE INDEX rp_decisoes_aval_idx ON public.rp_decisoes_humanas(avaliacao_id);
CREATE INDEX rp_contratos_posto_idx ON public.rp_contratos_preco(posto_id, produto, vigencia_inicio);
CREATE INDEX rp_precos_ref_idx ON public.rp_precos_referencia(produto, escopo, data_referencia);
CREATE INDEX rp_auditoria_ent_idx ON public.rp_auditoria(entidade, entidade_id, created_at);
CREATE INDEX IF NOT EXISTS frota_abast_veiculo_data_idx ON public.frota_abastecimentos(veiculo_id, data);
CREATE INDEX IF NOT EXISTS frota_abast_posto_data_idx ON public.frota_abastecimentos(posto_id, data);

-- Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rp_veiculo_parametros, public.rp_contratos_preco, public.rp_precos_referencia,
  public.rp_achados_catalogo, public.rp_motivos_taxonomia, public.rp_limites_aprovacao, public.rp_regras_config TO authenticated;
GRANT SELECT ON public.rp_features_snapshot, public.rp_avaliacoes, public.rp_auditoria TO authenticated;
GRANT SELECT, INSERT ON public.rp_decisoes_humanas TO authenticated;
GRANT ALL ON public.rp_veiculo_parametros, public.rp_contratos_preco, public.rp_precos_referencia, public.rp_achados_catalogo,
  public.rp_motivos_taxonomia, public.rp_limites_aprovacao, public.rp_regras_config, public.rp_features_snapshot,
  public.rp_avaliacoes, public.rp_decisoes_humanas, public.rp_auditoria TO service_role;

ALTER TABLE public.rp_veiculo_parametros ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rp_contratos_preco ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rp_precos_referencia ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rp_achados_catalogo ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rp_motivos_taxonomia ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rp_limites_aprovacao ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rp_regras_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rp_features_snapshot ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rp_avaliacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rp_decisoes_humanas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rp_auditoria ENABLE ROW LEVEL SECURITY;

-- Filial tables: read by filial, write by gestor
CREATE POLICY rp_vp_ver ON public.rp_veiculo_parametros FOR SELECT TO authenticated USING ((SELECT public.rp_filial_ve(auth.uid(), filial_id)));
CREATE POLICY rp_vp_gerir ON public.rp_veiculo_parametros FOR ALL TO authenticated USING ((SELECT public.rp_gestor(auth.uid()))) WITH CHECK ((SELECT public.rp_gestor(auth.uid())));
CREATE POLICY rp_cp_ver ON public.rp_contratos_preco FOR SELECT TO authenticated USING ((SELECT public.rp_filial_ve(auth.uid(), filial_id)));
CREATE POLICY rp_cp_gerir ON public.rp_contratos_preco FOR ALL TO authenticated USING ((SELECT public.rp_gestor(auth.uid()))) WITH CHECK ((SELECT public.rp_gestor(auth.uid())));
CREATE POLICY rp_la_ver ON public.rp_limites_aprovacao FOR SELECT TO authenticated USING (filial_id IS NULL OR (SELECT public.rp_filial_ve(auth.uid(), filial_id)));
CREATE POLICY rp_la_gerir ON public.rp_limites_aprovacao FOR ALL TO authenticated USING ((SELECT public.rp_gestor(auth.uid()))) WITH CHECK ((SELECT public.rp_gestor(auth.uid())));
CREATE POLICY rp_rc_ver ON public.rp_regras_config FOR SELECT TO authenticated USING (filial_id IS NULL OR (SELECT public.rp_filial_ve(auth.uid(), filial_id)));
CREATE POLICY rp_rc_gerir ON public.rp_regras_config FOR ALL TO authenticated USING ((SELECT public.rp_gestor(auth.uid()))) WITH CHECK ((SELECT public.rp_gestor(auth.uid())));
-- Shared catalogs: internal staff read, gestor writes
CREATE POLICY rp_pr_ver ON public.rp_precos_referencia FOR SELECT TO authenticated USING ((SELECT public.sgg_pode(auth.uid())));
CREATE POLICY rp_pr_gerir ON public.rp_precos_referencia FOR ALL TO authenticated USING ((SELECT public.rp_gestor(auth.uid()))) WITH CHECK ((SELECT public.rp_gestor(auth.uid())));
CREATE POLICY rp_ac_ver ON public.rp_achados_catalogo FOR SELECT TO authenticated USING ((SELECT public.sgg_pode(auth.uid())));
CREATE POLICY rp_ac_gerir ON public.rp_achados_catalogo FOR ALL TO authenticated USING ((SELECT public.rp_gestor(auth.uid()))) WITH CHECK ((SELECT public.rp_gestor(auth.uid())));
CREATE POLICY rp_mt_ver ON public.rp_motivos_taxonomia FOR SELECT TO authenticated USING ((SELECT public.sgg_pode(auth.uid())));
CREATE POLICY rp_mt_gerir ON public.rp_motivos_taxonomia FOR ALL TO authenticated USING ((SELECT public.rp_gestor(auth.uid()))) WITH CHECK ((SELECT public.rp_gestor(auth.uid())));
-- Server-written: read only
CREATE POLICY rp_fs_ver ON public.rp_features_snapshot FOR SELECT TO authenticated USING ((SELECT public.rp_filial_ve(auth.uid(), filial_id)));
CREATE POLICY rp_av_ver ON public.rp_avaliacoes FOR SELECT TO authenticated USING ((SELECT public.rp_filial_ve(auth.uid(), filial_id)));
CREATE POLICY rp_au_ver ON public.rp_auditoria FOR SELECT TO authenticated USING ((SELECT public.rp_gestor(auth.uid())) OR (SELECT public.rp_filial_ve(auth.uid(), filial_id)));
-- Human decisions: append-only, own user, visible evaluation
CREATE POLICY rp_dh_ver ON public.rp_decisoes_humanas FOR SELECT TO authenticated USING ((SELECT public.rp_filial_ve(auth.uid(), filial_id)));
CREATE POLICY rp_dh_inserir ON public.rp_decisoes_humanas FOR INSERT TO authenticated WITH CHECK (
  usuario_id = auth.uid() AND EXISTS (SELECT 1 FROM public.rp_avaliacoes a WHERE a.id = avaliacao_id AND a.filial_id IS NOT DISTINCT FROM rp_decisoes_humanas.filial_id
    AND public.rp_filial_ve(auth.uid(), a.filial_id)));

-- updated_at
CREATE TRIGGER rp_vp_touch BEFORE UPDATE ON public.rp_veiculo_parametros FOR EACH ROW EXECUTE FUNCTION public.rp_touch();
CREATE TRIGGER rp_cp_touch BEFORE UPDATE ON public.rp_contratos_preco FOR EACH ROW EXECUTE FUNCTION public.rp_touch();
CREATE TRIGGER rp_pr_touch BEFORE UPDATE ON public.rp_precos_referencia FOR EACH ROW EXECUTE FUNCTION public.rp_touch();
CREATE TRIGGER rp_ac_touch BEFORE UPDATE ON public.rp_achados_catalogo FOR EACH ROW EXECUTE FUNCTION public.rp_touch();
CREATE TRIGGER rp_mt_touch BEFORE UPDATE ON public.rp_motivos_taxonomia FOR EACH ROW EXECUTE FUNCTION public.rp_touch();
CREATE TRIGGER rp_la_touch BEFORE UPDATE ON public.rp_limites_aprovacao FOR EACH ROW EXECUTE FUNCTION public.rp_touch();
CREATE TRIGGER rp_rc_touch BEFORE UPDATE ON public.rp_regras_config FOR EACH ROW EXECUTE FUNCTION public.rp_touch();

-- Append-only guard for evaluations, snapshots, decisions, audit
CREATE OR REPLACE FUNCTION public.rp_imutavel() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN RAISE EXCEPTION 'Registro imutável: % não pode ser alterado nem excluído', TG_TABLE_NAME; END $$;
CREATE TRIGGER rp_fs_imutavel BEFORE UPDATE OR DELETE ON public.rp_features_snapshot FOR EACH ROW EXECUTE FUNCTION public.rp_imutavel();
CREATE TRIGGER rp_av_imutavel BEFORE UPDATE OR DELETE ON public.rp_avaliacoes FOR EACH ROW EXECUTE FUNCTION public.rp_imutavel();
CREATE TRIGGER rp_dh_imutavel BEFORE UPDATE OR DELETE ON public.rp_decisoes_humanas FOR EACH ROW EXECUTE FUNCTION public.rp_imutavel();
CREATE TRIGGER rp_au_imutavel BEFORE UPDATE OR DELETE ON public.rp_auditoria FOR EACH ROW EXECUTE FUNCTION public.rp_imutavel();

-- Audit trail
CREATE OR REPLACE FUNCTION public.rp_auditar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r jsonb := to_jsonb(COALESCE(NEW, OLD));
BEGIN
  INSERT INTO public.rp_auditoria(entidade, entidade_id, filial_id, acao, valor_anterior, valor_novo, usuario_id)
  VALUES (TG_TABLE_NAME, COALESCE(r->>'id', r->>'codigo'), NULLIF(r->>'filial_id','')::uuid, lower(TG_OP),
    CASE WHEN TG_OP<>'INSERT' THEN to_jsonb(OLD) END, CASE WHEN TG_OP<>'DELETE' THEN to_jsonb(NEW) END, auth.uid());
  RETURN COALESCE(NEW, OLD);
END $$;
REVOKE EXECUTE ON FUNCTION public.rp_auditar() FROM anon, authenticated, public;
CREATE TRIGGER rp_vp_aud AFTER INSERT OR UPDATE OR DELETE ON public.rp_veiculo_parametros FOR EACH ROW EXECUTE FUNCTION public.rp_auditar();
CREATE TRIGGER rp_cp_aud AFTER INSERT OR UPDATE OR DELETE ON public.rp_contratos_preco FOR EACH ROW EXECUTE FUNCTION public.rp_auditar();
CREATE TRIGGER rp_pr_aud AFTER INSERT OR UPDATE OR DELETE ON public.rp_precos_referencia FOR EACH ROW EXECUTE FUNCTION public.rp_auditar();
CREATE TRIGGER rp_ac_aud AFTER INSERT OR UPDATE OR DELETE ON public.rp_achados_catalogo FOR EACH ROW EXECUTE FUNCTION public.rp_auditar();
CREATE TRIGGER rp_mt_aud AFTER INSERT OR UPDATE OR DELETE ON public.rp_motivos_taxonomia FOR EACH ROW EXECUTE FUNCTION public.rp_auditar();
CREATE TRIGGER rp_la_aud AFTER INSERT OR UPDATE OR DELETE ON public.rp_limites_aprovacao FOR EACH ROW EXECUTE FUNCTION public.rp_auditar();
CREATE TRIGGER rp_rc_aud AFTER INSERT OR UPDATE OR DELETE ON public.rp_regras_config FOR EACH ROW EXECUTE FUNCTION public.rp_auditar();
CREATE TRIGGER rp_av_aud AFTER INSERT ON public.rp_avaliacoes FOR EACH ROW EXECUTE FUNCTION public.rp_auditar();
CREATE TRIGGER rp_dh_aud AFTER INSERT ON public.rp_decisoes_humanas FOR EACH ROW EXECUTE FUNCTION public.rp_auditar();

-- View: fill-up + latest evaluation (respects caller RLS)
CREATE VIEW public.vw_rp_abastecimento_avaliacao WITH (security_invoker = true) AS
SELECT a.id AS abastecimento_id, a.filial_id, a.data, a.placa, a.veiculo_id, a.posto_id, a.posto, a.combustivel,
       a.litros, a.valor_total, CASE WHEN a.litros > 0 THEN round(a.valor_total / a.litros, 3) END AS preco_litro,
       a.km, a.motorista, a.colaborador_id, a.nf_numero,
       v.id AS avaliacao_id, v.engine_version, v.decisao, v.score, v.classe_risco, v.confianca, v.acao_requerida,
       v.alcada, v.prazo_sla_horas, v.bloqueia_custo, v.achados, v.preco_referencia, v.features_snapshot_id,
       v.created_at AS avaliado_em
FROM public.frota_abastecimentos a
LEFT JOIN LATERAL (SELECT * FROM public.rp_avaliacoes x WHERE x.abastecimento_id = a.id ORDER BY x.created_at DESC LIMIT 1) v ON true;
GRANT SELECT ON public.vw_rp_abastecimento_avaliacao TO authenticated, service_role;