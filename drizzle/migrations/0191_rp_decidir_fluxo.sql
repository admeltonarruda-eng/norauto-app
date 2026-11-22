ALTER TABLE public.rp_decisoes_humanas ADD COLUMN IF NOT EXISTS anexo_path text, ADD COLUMN IF NOT EXISTS etapa text NOT NULL DEFAULT 'unica' CHECK (etapa IN ('unica','primeira','segunda'));

CREATE OR REPLACE FUNCTION public.rp_nivel_usuario(_u uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE WHEN public.has_role(_u,'admin') OR public.has_role(_u,'gerente_geral') THEN 3
              WHEN public.has_role(_u,'gestor') THEN 2
              WHEN public.has_role(_u,'fiscal') OR public.has_role(_u,'analista') THEN 1 ELSE 0 END $$;
CREATE OR REPLACE FUNCTION public.rp_nivel_perfil(_p text) RETURNS integer LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE _p WHEN 'admin' THEN 3 WHEN 'gerente_geral' THEN 3 WHEN 'gestor' THEN 2 WHEN 'fiscal' THEN 1 WHEN 'analista' THEN 1 ELSE 9 END $$;
-- Alçada exigida: faixa (min, max] — "até 500" inclui 500; sem faixa cadastrada exige controladoria.
CREATE OR REPLACE FUNCTION public.rp_nivel_exigido(_valor numeric, _filial uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT COALESCE((SELECT public.rp_nivel_perfil(perfil_aprovador) FROM public.rp_limites_aprovacao
    WHERE (filial_id IS NULL OR filial_id = _filial) AND COALESCE(_valor,0) >= valor_min AND (valor_max IS NULL OR COALESCE(_valor,0) <= valor_max)
    ORDER BY (filial_id IS NULL), valor_min LIMIT 1), 3) $$;

CREATE OR REPLACE FUNCTION public.rp_decisao_validar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a record; f record; m record; prim record;
BEGIN
  SELECT * INTO a FROM public.rp_avaliacoes WHERE id = NEW.avaliacao_id;
  SELECT lancado_por, valor_total INTO f FROM public.frota_abastecimentos WHERE id = a.abastecimento_id;
  IF f.lancado_por IS NOT NULL AND f.lancado_por = NEW.usuario_id THEN RAISE EXCEPTION 'Segregação: quem lançou não pode decidir o próprio abastecimento'; END IF;
  IF public.rp_nivel_usuario(NEW.usuario_id) < public.rp_nivel_exigido(f.valor_total, a.filial_id) THEN RAISE EXCEPTION 'Fora da sua alçada para este valor'; END IF;
  SELECT * INTO m FROM public.rp_motivos_taxonomia WHERE codigo = NEW.motivo_codigo;
  IF m IS NULL OR NOT m.ativo THEN RAISE EXCEPTION 'Motivo inexistente ou inativo'; END IF;
  IF m.exige_anexo AND COALESCE(btrim(NEW.anexo_path),'') = '' THEN RAISE EXCEPTION 'Este motivo exige anexo'; END IF;
  IF NEW.acao IN ('aprovar','aprovar_com_ressalva') AND m.exige_segundo_aprovador THEN
    SELECT * INTO prim FROM public.rp_decisoes_humanas WHERE avaliacao_id = NEW.avaliacao_id AND etapa = 'primeira' ORDER BY created_at DESC LIMIT 1;
    IF prim IS NULL OR NOT EXISTS (SELECT 1 FROM public.rp_decisoes_humanas WHERE avaliacao_id = NEW.avaliacao_id AND etapa='primeira' AND id = prim.id)
       OR EXISTS (SELECT 1 FROM public.rp_decisoes_humanas WHERE avaliacao_id = NEW.avaliacao_id AND etapa='segunda' AND created_at > prim.created_at) THEN
      NEW.etapa := 'primeira';
    ELSE
      IF prim.usuario_id = NEW.usuario_id THEN RAISE EXCEPTION 'O segundo aprovador precisa ser outra pessoa'; END IF;
      NEW.etapa := 'segunda';
    END IF;
  ELSE NEW.etapa := 'unica';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.rp_decisao_validar() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.rp_nivel_usuario(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.rp_nivel_exigido(numeric, uuid) FROM anon;
CREATE TRIGGER rp_dh_validar BEFORE INSERT ON public.rp_decisoes_humanas FOR EACH ROW EXECUTE FUNCTION public.rp_decisao_validar();