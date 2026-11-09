CREATE TABLE public.permissoes_perfil (
  role public.app_role NOT NULL,
  modulo text NOT NULL,
  ver boolean NOT NULL DEFAULT false,
  editar boolean NOT NULL DEFAULT false,
  excluir boolean NOT NULL DEFAULT false,
  aprovar boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  PRIMARY KEY (role, modulo)
);
CREATE TABLE public.permissoes_usuario (
  user_id uuid NOT NULL,
  modulo text NOT NULL,
  ver boolean, editar boolean, excluir boolean, aprovar boolean,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  PRIMARY KEY (user_id, modulo)
);
CREATE TABLE public.permissoes_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alvo text NOT NULL,
  modulo text NOT NULL,
  antes jsonb, depois jsonb,
  alterado_por uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.permissoes_perfil, public.permissoes_usuario TO authenticated;
GRANT SELECT ON public.permissoes_log TO authenticated;
GRANT ALL ON public.permissoes_perfil, public.permissoes_usuario, public.permissoes_log TO service_role;
ALTER TABLE public.permissoes_perfil ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissoes_usuario ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissoes_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "perfil le" ON public.permissoes_perfil FOR SELECT TO authenticated USING (true);
CREATE POLICY "perfil admin" ON public.permissoes_perfil FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "usuario le" ON public.permissoes_usuario FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "usuario admin" ON public.permissoes_usuario FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "log admin" ON public.permissoes_log FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public.tg_permissoes_log() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; alvo text;
BEGIN
  r := COALESCE(NEW, OLD);
  IF TG_TABLE_NAME = 'permissoes_perfil' THEN alvo := 'perfil:' || r.role::text; ELSE alvo := 'usuario:' || r.user_id::text; END IF;
  INSERT INTO public.permissoes_log(alvo, modulo, antes, depois, alterado_por)
  VALUES (alvo, r.modulo, CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END, CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END, auth.uid());
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER tg_permissoes_perfil_log AFTER INSERT OR UPDATE OR DELETE ON public.permissoes_perfil FOR EACH ROW EXECUTE FUNCTION public.tg_permissoes_log();
CREATE TRIGGER tg_permissoes_usuario_log AFTER INSERT OR UPDATE OR DELETE ON public.permissoes_usuario FOR EACH ROW EXECUTE FUNCTION public.tg_permissoes_log();

CREATE OR REPLACE FUNCTION public.tem_permissao(_uid uuid, _modulo text, _acao text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE o boolean; p boolean;
BEGIN
  IF public.has_role(_uid, 'admin') THEN RETURN true; END IF;
  SELECT CASE _acao WHEN 'ver' THEN ver WHEN 'editar' THEN editar WHEN 'excluir' THEN excluir WHEN 'aprovar' THEN aprovar END
    INTO o FROM public.permissoes_usuario WHERE user_id = _uid AND modulo = _modulo;
  IF o IS NOT NULL THEN RETURN o; END IF;
  SELECT bool_or(CASE _acao WHEN 'ver' THEN pp.ver WHEN 'editar' THEN pp.editar WHEN 'excluir' THEN pp.excluir WHEN 'aprovar' THEN pp.aprovar END)
    INTO p FROM public.permissoes_perfil pp JOIN public.user_roles ur ON ur.role = pp.role WHERE ur.user_id = _uid AND pp.modulo = _modulo;
  RETURN COALESCE(p, false);
END $$;
GRANT EXECUTE ON FUNCTION public.tem_permissao(uuid, text, text) TO authenticated;

INSERT INTO public.permissoes_perfil(role, modulo, ver, editar, excluir, aprovar)
SELECT r.role::public.app_role, m.modulo,
  CASE WHEN m.restrito IS NULL THEN true ELSE r.role = ANY(m.restrito) END,
  r.role IN ('gerente_geral','gestor','fiscal','analista') AND (m.restrito IS NULL OR r.role = ANY(m.restrito)) AND m.modulo NOT IN ('filiais','admin'),
  r.role IN ('gerente_geral','gestor') AND (m.restrito IS NULL OR r.role = ANY(m.restrito)) AND m.modulo NOT IN ('filiais','admin'),
  r.role IN ('gerente_geral','gestor','fiscal') AND (m.restrito IS NULL OR r.role = ANY(m.restrito)) AND m.modulo NOT IN ('filiais','admin')
FROM (VALUES ('gerente_geral'),('gestor'),('fiscal'),('analista'),('fornecedor')) r(role)
CROSS JOIN (VALUES
  ('dashboard', NULL::text[]), ('contratos_painel', NULL), ('medicoes', NULL), ('medicoes_lote', ARRAY['gestor','fiscal']),
  ('medicoes_emails', ARRAY['gestor','gerente_geral']), ('contratos', NULL), ('faturamento', NULL), ('orcamento', NULL),
  ('gestao_frota', ARRAY['gestor','fiscal','analista','gerente_geral']), ('pneus', ARRAY['gestor','fiscal','analista','gerente_geral']),
  ('abastecimento', ARRAY['gestor','fiscal','analista','gerente_geral']), ('frota', ARRAY['gestor','fiscal','analista','gerente_geral']),
  ('manutencao', ARRAY['gestor','fiscal','analista','gerente_geral']), ('relatorios', ARRAY['gestor','fiscal','analista','gerente_geral']),
  ('sla', NULL), ('auditoria', NULL), ('sgg', ARRAY['gestor','fiscal','analista','gerente_geral']),
  ('escalas', ARRAY['gestor','fiscal','analista','gerente_geral']), ('assistente', NULL), ('regras', ARRAY['gestor']),
  ('filiais', ARRAY[]::text[]), ('admin', ARRAY[]::text[])
) m(modulo, restrito);