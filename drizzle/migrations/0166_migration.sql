-- RH Academy: 12 módulos, um registro por linha, campos específicos em `dados`.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['rh_nr1','rh_vagas','rh_candidatos','rh_cargos','rh_pesquisas','rh_entrevistas','rh_avaliacoes','rh_desligamentos','rh_metas','rh_pdi'] LOOP
    EXECUTE format($f$
      CREATE TABLE public.%1$I (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        filial_id uuid REFERENCES public.filiais(id),
        colaborador_id uuid REFERENCES public.sgg_colaboradores(id) ON DELETE SET NULL,
        titulo text NOT NULL,
        status text NOT NULL DEFAULT 'aberto',
        data date,
        dados jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid DEFAULT auth.uid(),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      GRANT SELECT, INSERT, UPDATE, DELETE ON public.%1$I TO authenticated;
      GRANT ALL ON public.%1$I TO service_role;
      ALTER TABLE public.%1$I ENABLE ROW LEVEL SECURITY;
      CREATE POLICY rh_filial ON public.%1$I FOR ALL TO authenticated
        USING ((SELECT sgg_pode(auth.uid())) AND ((SELECT ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT filiais_efetivas(auth.uid())))))
        WITH CHECK ((SELECT sgg_pode(auth.uid())) AND ((SELECT ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT filiais_permitidas(auth.uid())))));
      CREATE INDEX ON public.%1$I (filial_id);
    $f$, t);
  END LOOP;
END $$;

CREATE TABLE public.rh_academy_historico (
  id bigserial PRIMARY KEY,
  tabela text NOT NULL,
  registro_id uuid NOT NULL,
  filial_id uuid,
  acao text NOT NULL,
  antes jsonb,
  depois jsonb,
  user_id uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.rh_academy_historico TO authenticated;
GRANT ALL ON public.rh_academy_historico TO service_role;
ALTER TABLE public.rh_academy_historico ENABLE ROW LEVEL SECURITY;
CREATE POLICY rh_hist_ler ON public.rh_academy_historico FOR SELECT TO authenticated
  USING ((SELECT sgg_pode(auth.uid())) AND ((SELECT ve_tudo(auth.uid())) OR (filial_id IS NOT NULL AND filial_id IN (SELECT filiais_efetivas(auth.uid())))));

CREATE OR REPLACE FUNCTION public.rh_academy_log() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN NEW.updated_at := now(); END IF;
  INSERT INTO public.rh_academy_historico(tabela, registro_id, filial_id, acao, antes, depois)
  VALUES (TG_TABLE_NAME, COALESCE(NEW.id, OLD.id), COALESCE(NEW.filial_id, OLD.filial_id), lower(TG_OP),
    CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END, CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END);
  RETURN COALESCE(NEW, OLD);
END $$;
REVOKE EXECUTE ON FUNCTION public.rh_academy_log() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['rh_nr1','rh_vagas','rh_candidatos','rh_cargos','rh_pesquisas','rh_entrevistas','rh_avaliacoes','rh_desligamentos','rh_metas','rh_pdi'] LOOP
    EXECUTE format('CREATE TRIGGER rh_log BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.rh_academy_log()', t);
  END LOOP;
END $$;