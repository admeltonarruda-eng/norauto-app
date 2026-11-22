CREATE TABLE public.rp_motoristas(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), filial_id uuid NOT NULL,
  nome text NOT NULL CHECK (length(btrim(nome)) BETWEEN 3 AND 150),
  cnh text NOT NULL CHECK (cnh ~ '^\d{11}$'),
  status text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo','afastado','inativo')),
  perfil_km_l_medio numeric, perfil_desvio_pct numeric,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (filial_id, cnh));

CREATE TABLE public.rp_posto_dados(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  posto_id uuid NOT NULL UNIQUE REFERENCES public.frota_postos(id) ON DELETE CASCADE,
  filial_id uuid, razao_social text, nome_fantasia text, bandeira text, cidade text,
  uf text CHECK (uf IS NULL OR uf IN ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
  lat numeric CHECK (lat IS NULL OR lat BETWEEN -90 AND 90),
  lng numeric CHECK (lng IS NULL OR lng BETWEEN -180 AND 180),
  status text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo','suspenso','inativo')),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.rp_motoristas, public.rp_posto_dados TO authenticated;
GRANT ALL ON public.rp_motoristas, public.rp_posto_dados TO service_role;
ALTER TABLE public.rp_motoristas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rp_posto_dados ENABLE ROW LEVEL SECURITY;
CREATE POLICY rp_mo_ver ON public.rp_motoristas FOR SELECT TO authenticated USING ((SELECT public.rp_filial_ve(auth.uid(), filial_id)));
CREATE POLICY rp_mo_gerir ON public.rp_motoristas FOR ALL TO authenticated USING ((SELECT public.rp_gestor(auth.uid()))) WITH CHECK ((SELECT public.rp_gestor(auth.uid())));
CREATE POLICY rp_pd_ver ON public.rp_posto_dados FOR SELECT TO authenticated USING ((SELECT public.rp_filial_ve(auth.uid(), filial_id)));
CREATE POLICY rp_pd_gerir ON public.rp_posto_dados FOR ALL TO authenticated USING ((SELECT public.rp_gestor(auth.uid()))) WITH CHECK ((SELECT public.rp_gestor(auth.uid())));
CREATE TRIGGER rp_mo_touch BEFORE UPDATE ON public.rp_motoristas FOR EACH ROW EXECUTE FUNCTION public.rp_touch();
CREATE TRIGGER rp_pd_touch BEFORE UPDATE ON public.rp_posto_dados FOR EACH ROW EXECUTE FUNCTION public.rp_touch();
CREATE TRIGGER rp_mo_aud AFTER INSERT OR UPDATE OR DELETE ON public.rp_motoristas FOR EACH ROW EXECUTE FUNCTION public.rp_auditar();
CREATE TRIGGER rp_pd_aud AFTER INSERT OR UPDATE OR DELETE ON public.rp_posto_dados FOR EACH ROW EXECUTE FUNCTION public.rp_auditar();

-- Required vehicle parameters
ALTER TABLE public.rp_veiculo_parametros ALTER COLUMN capacidade_tanque_l SET NOT NULL;
ALTER TABLE public.rp_veiculo_parametros ALTER COLUMN consumo_homologado_km_l SET NOT NULL;

-- No overlapping active contracts per station + product
ALTER TABLE public.rp_contratos_preco ADD CONSTRAINT rp_contratos_sem_sobreposicao
  EXCLUDE USING gist (posto_id WITH =, upper(btrim(produto)) WITH =, daterange(vigencia_inicio, vigencia_fim, '[]') WITH &&) WHERE (ativo);

-- Valid ranges
ALTER TABLE public.rp_limites_aprovacao ADD CONSTRAINT rp_limites_perfil_ok CHECK (perfil_aprovador IN ('analista','fiscal','gestor','gerente_geral','admin'));
ALTER TABLE public.rp_limites_aprovacao ADD CONSTRAINT rp_limites_sem_sobreposicao
  EXCLUDE USING gist (COALESCE(filial_id,'00000000-0000-0000-0000-000000000000'::uuid) WITH =, perfil_aprovador WITH =, numrange(valor_min, valor_max, '[)') WITH &&);

-- Versioned rules: only closing vigência is allowed, never editing value, never deleting
ALTER TABLE public.rp_regras_config ADD CONSTRAINT rp_regras_sem_sobreposicao
  EXCLUDE USING gist (COALESCE(filial_id,'00000000-0000-0000-0000-000000000000'::uuid) WITH =, chave WITH =, daterange(vigencia_inicio, vigencia_fim, '[]') WITH &&);
CREATE OR REPLACE FUNCTION public.rp_regras_guarda() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Regras não são excluídas; encerre a vigência criando nova versão'; END IF;
  IF NEW.chave IS DISTINCT FROM OLD.chave OR NEW.valor IS DISTINCT FROM OLD.valor OR NEW.filial_id IS DISTINCT FROM OLD.filial_id
     OR NEW.vigencia_inicio IS DISTINCT FROM OLD.vigencia_inicio OR OLD.vigencia_fim IS NOT NULL THEN
    RAISE EXCEPTION 'Regra versionada: só é permitido encerrar a vigência de uma versão aberta';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER rp_regras_guarda BEFORE UPDATE OR DELETE ON public.rp_regras_config FOR EACH ROW EXECUTE FUNCTION public.rp_regras_guarda();

CREATE OR REPLACE FUNCTION public.rp_regra_nova_versao(_filial uuid, _chave text, _valor jsonb, _inicio date) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE _id uuid; _ant record;
BEGIN
  IF NOT public.rp_gestor(auth.uid()) THEN RAISE EXCEPTION 'Sem permissão para alterar regras'; END IF;
  IF _chave IS NULL OR _chave !~ '^[a-z0-9_.]{2,80}$' THEN RAISE EXCEPTION 'Chave inválida'; END IF;
  IF _inicio IS NULL THEN RAISE EXCEPTION 'Informe o início da vigência'; END IF;
  SELECT * INTO _ant FROM public.rp_regras_config WHERE chave=_chave AND filial_id IS NOT DISTINCT FROM _filial AND vigencia_fim IS NULL FOR UPDATE;
  IF FOUND THEN
    IF _inicio <= _ant.vigencia_inicio THEN RAISE EXCEPTION 'A nova vigência deve começar depois de %', _ant.vigencia_inicio; END IF;
    UPDATE public.rp_regras_config SET vigencia_fim = _inicio - 1 WHERE id = _ant.id;
  END IF;
  INSERT INTO public.rp_regras_config(filial_id, chave, valor, vigencia_inicio) VALUES (_filial, _chave, _valor, _inicio) RETURNING id INTO _id;
  RETURN _id;
END $$;
REVOKE EXECUTE ON FUNCTION public.rp_regra_nova_versao(uuid,text,jsonb,date) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.rp_regra_nova_versao(uuid,text,jsonb,date) TO authenticated;

-- CNPJ check digits
CREATE OR REPLACE FUNCTION public.rp_cnpj_valido(_c text) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE d text := regexp_replace(coalesce(_c,''),'\D','','g'); s int; r int; i int;
  p1 int[] := ARRAY[5,4,3,2,9,8,7,6,5,4,3,2]; p2 int[] := ARRAY[6,5,4,3,2,9,8,7,6,5,4,3,2];
BEGIN
  IF length(d)<>14 OR d ~ '^(\d)\1{13}$' THEN RETURN false; END IF;
  s:=0; FOR i IN 1..12 LOOP s:=s+substr(d,i,1)::int*p1[i]; END LOOP; r:=s%11; r:=CASE WHEN r<2 THEN 0 ELSE 11-r END;
  IF r<>substr(d,13,1)::int THEN RETURN false; END IF;
  s:=0; FOR i IN 1..13 LOOP s:=s+substr(d,i,1)::int*p2[i]; END LOOP; r:=s%11; r:=CASE WHEN r<2 THEN 0 ELSE 11-r END;
  RETURN r=substr(d,14,1)::int;
END $$;

CREATE OR REPLACE FUNCTION public.rp_posto_definir_cnpj(_posto uuid, _cnpj text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _ant text; _fil uuid; _novo text := regexp_replace(coalesce(_cnpj,''),'\D','','g');
BEGIN
  IF NOT public.rp_gestor(auth.uid()) THEN RAISE EXCEPTION 'Sem permissão para alterar o posto'; END IF;
  IF NOT public.rp_cnpj_valido(_novo) THEN RAISE EXCEPTION 'CNPJ inválido: confira os dígitos verificadores'; END IF;
  SELECT cnpj, filial_id INTO _ant, _fil FROM public.frota_postos WHERE id=_posto FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Posto não encontrado'; END IF;
  UPDATE public.frota_postos SET cnpj=_novo WHERE id=_posto;
  INSERT INTO public.rp_auditoria(entidade, entidade_id, filial_id, acao, valor_anterior, valor_novo, usuario_id)
  VALUES ('frota_postos', _posto::text, _fil, 'update', jsonb_build_object('cnpj',_ant), jsonb_build_object('cnpj',_novo), auth.uid());
  RETURN _novo;
END $$;
REVOKE EXECUTE ON FUNCTION public.rp_posto_definir_cnpj(uuid,text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.rp_posto_definir_cnpj(uuid,text) TO authenticated;