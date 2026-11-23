CREATE TABLE public.sst_ocorrencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('com_afastamento','sem_afastamento','quase_acidente','incidente','trajeto','doenca')),
  ocorrido_em date NOT NULL,
  hora text,
  filial_id uuid NOT NULL REFERENCES public.filiais(id),
  colaborador_id uuid REFERENCES public.sgg_colaboradores(id),
  local text NOT NULL DEFAULT '',
  descricao text NOT NULL,
  parte_corpo text, agente_causador text,
  causa text NOT NULL DEFAULT '',
  dias_afastado integer NOT NULL DEFAULT 0 CHECK (dias_afastado >= 0),
  dias_debitados integer NOT NULL DEFAULT 0 CHECK (dias_debitados >= 0),
  cat_numero text,
  status text NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','investigacao','encerrada')),
  acao_id uuid REFERENCES public.sgg_acoes(id),
  criado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.sst_ocorrencias TO authenticated;
GRANT ALL ON public.sst_ocorrencias TO service_role;
ALTER TABLE public.sst_ocorrencias ENABLE ROW LEVEL SECURITY;
CREATE POLICY sst_oc_ler ON public.sst_ocorrencias FOR SELECT TO authenticated USING ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR filial_id IN (SELECT public.filiais_efetivas(auth.uid()))));
CREATE POLICY sst_oc_criar ON public.sst_ocorrencias FOR INSERT TO authenticated WITH CHECK ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR filial_id IN (SELECT public.filiais_permitidas(auth.uid()))));
CREATE POLICY sst_oc_editar ON public.sst_ocorrencias FOR UPDATE TO authenticated USING ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR filial_id IN (SELECT public.filiais_permitidas(auth.uid())))) WITH CHECK ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR filial_id IN (SELECT public.filiais_permitidas(auth.uid()))));
CREATE INDEX sst_oc_data_idx ON public.sst_ocorrencias(ocorrido_em DESC);

-- Histórico somente leitura de toda criação/alteração; encerrar exige causa.
CREATE TABLE public.sst_ocorrencias_historico (
  id bigserial PRIMARY KEY, ocorrencia_id uuid NOT NULL, acao text NOT NULL, antes jsonb, depois jsonb, usuario uuid, em timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.sst_ocorrencias_historico TO authenticated;
GRANT ALL ON public.sst_ocorrencias_historico TO service_role;
ALTER TABLE public.sst_ocorrencias_historico ENABLE ROW LEVEL SECURITY;
CREATE POLICY sst_hist_ler ON public.sst_ocorrencias_historico FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.sst_ocorrencias o WHERE o.id = ocorrencia_id));

CREATE OR REPLACE FUNCTION public.tg_sst_ocorrencias() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.ocorrido_em > current_date THEN RAISE EXCEPTION 'A data da ocorrência não pode ser futura.'; END IF;
  IF NEW.tipo IN ('com_afastamento','sem_afastamento','trajeto','doenca') AND NEW.colaborador_id IS NULL THEN RAISE EXCEPTION 'Acidente precisa do colaborador envolvido.'; END IF;
  IF NEW.tipo <> 'com_afastamento' AND NEW.dias_afastado > 0 THEN RAISE EXCEPTION 'Dias afastado só valem para acidente com afastamento.'; END IF;
  IF NEW.status = 'encerrada' AND length(trim(NEW.causa)) < 5 THEN RAISE EXCEPTION 'Para encerrar, registre a causa apurada.'; END IF;
  IF TG_OP = 'INSERT' THEN NEW.criado_por := auth.uid(); NEW.created_at := now();
  ELSE NEW.criado_por := OLD.criado_por; NEW.created_at := OLD.created_at; END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER sst_ocorrencias_prep BEFORE INSERT OR UPDATE ON public.sst_ocorrencias FOR EACH ROW EXECUTE FUNCTION public.tg_sst_ocorrencias();

CREATE OR REPLACE FUNCTION public.tg_sst_ocorrencias_log() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.sst_ocorrencias_historico (ocorrencia_id, acao, antes, depois, usuario)
  VALUES (NEW.id, lower(TG_OP), CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END, to_jsonb(NEW), auth.uid());
  RETURN NEW;
END $$;
CREATE TRIGGER sst_ocorrencias_log AFTER INSERT OR UPDATE ON public.sst_ocorrencias FOR EACH ROW EXECUTE FUNCTION public.tg_sst_ocorrencias_log();
REVOKE EXECUTE ON FUNCTION public.tg_sst_ocorrencias() FROM anon, public, authenticated;
REVOKE EXECUTE ON FUNCTION public.tg_sst_ocorrencias_log() FROM anon, public, authenticated;