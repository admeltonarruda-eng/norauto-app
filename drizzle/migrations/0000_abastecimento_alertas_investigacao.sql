CREATE TABLE public.abastecimento_alertas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  abastecimento_id uuid NOT NULL REFERENCES public.frota_abastecimentos(id) ON DELETE CASCADE,
  filial_id uuid REFERENCES public.filiais(id),
  tipo text NOT NULL CHECK (tipo IN ('duplicidade','valor','litros','km','preco')),
  severidade text NOT NULL CHECK (severidade IN ('alta','media')),
  fonte text NOT NULL CHECK (fonte IN ('regra','ia')),
  motivo text NOT NULL,
  status text NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto','em_investigacao','procedente','improcedente','resolvido')),
  cupom_conferencia jsonb,
  cupom_conferido_em timestamptz,
  criado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (abastecimento_id, tipo, fonte)
);
GRANT SELECT, INSERT ON public.abastecimento_alertas TO authenticated;
GRANT ALL ON public.abastecimento_alertas TO service_role;
ALTER TABLE public.abastecimento_alertas ENABLE ROW LEVEL SECURITY;
CREATE POLICY abast_alertas_select ON public.abastecimento_alertas FOR SELECT TO authenticated
  USING (public.sgg_pode(auth.uid()) AND EXISTS (SELECT 1 FROM public.frota_abastecimentos a WHERE a.id = abastecimento_id));
CREATE POLICY abast_alertas_insert ON public.abastecimento_alertas FOR INSERT TO authenticated
  WITH CHECK (public.sgg_pode(auth.uid()) AND status = 'aberto' AND cupom_conferencia IS NULL
    AND EXISTS (SELECT 1 FROM public.frota_abastecimentos a WHERE a.id = abastecimento_id));
CREATE INDEX abastecimento_alertas_status_idx ON public.abastecimento_alertas (status, created_at DESC);

CREATE TABLE public.abastecimento_alerta_notas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alerta_id uuid NOT NULL REFERENCES public.abastecimento_alertas(id) ON DELETE CASCADE,
  autor uuid NOT NULL DEFAULT auth.uid(),
  texto text NOT NULL CHECK (length(btrim(texto)) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.abastecimento_alerta_notas TO authenticated;
GRANT ALL ON public.abastecimento_alerta_notas TO service_role;
ALTER TABLE public.abastecimento_alerta_notas ENABLE ROW LEVEL SECURITY;
CREATE POLICY abast_notas_select ON public.abastecimento_alerta_notas FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.abastecimento_alertas x WHERE x.id = alerta_id));
CREATE POLICY abast_notas_insert ON public.abastecimento_alerta_notas FOR INSERT TO authenticated
  WITH CHECK (autor = auth.uid() AND EXISTS (SELECT 1 FROM public.abastecimento_alertas x WHERE x.id = alerta_id));

CREATE TABLE public.abastecimento_alerta_historico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alerta_id uuid NOT NULL REFERENCES public.abastecimento_alertas(id) ON DELETE CASCADE,
  acao text NOT NULL,
  de text,
  para text,
  nota text,
  detalhe jsonb,
  autor uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.abastecimento_alerta_historico TO authenticated;
GRANT ALL ON public.abastecimento_alerta_historico TO service_role;
ALTER TABLE public.abastecimento_alerta_historico ENABLE ROW LEVEL SECURITY;
CREATE POLICY abast_hist_select ON public.abastecimento_alerta_historico FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.abastecimento_alertas x WHERE x.id = alerta_id));
CREATE INDEX abastecimento_alerta_historico_idx ON public.abastecimento_alerta_historico (alerta_id, created_at);

CREATE OR REPLACE FUNCTION public.tg_abast_alerta_filial() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  SELECT filial_id INTO NEW.filial_id FROM public.frota_abastecimentos WHERE id = NEW.abastecimento_id;
  RETURN NEW;
END $$;
CREATE TRIGGER abast_alerta_filial BEFORE INSERT ON public.abastecimento_alertas FOR EACH ROW EXECUTE FUNCTION public.tg_abast_alerta_filial();

CREATE OR REPLACE FUNCTION public.tg_abast_alerta_log() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'abastecimento_alerta_notas' THEN
    INSERT INTO public.abastecimento_alerta_historico (alerta_id, acao, nota, autor) VALUES (NEW.alerta_id, 'nota', NEW.texto, NEW.autor);
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.abastecimento_alerta_historico (alerta_id, acao, para, detalhe, autor)
    VALUES (NEW.id, 'criado', NEW.status, jsonb_build_object('tipo', NEW.tipo, 'fonte', NEW.fonte, 'motivo', NEW.motivo), NEW.criado_por);
  ELSE
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      INSERT INTO public.abastecimento_alerta_historico (alerta_id, acao, de, para, nota)
      VALUES (NEW.id, 'status', OLD.status, NEW.status, NULLIF(current_setting('app.alerta_nota', true), ''));
    END IF;
    IF NEW.cupom_conferencia IS DISTINCT FROM OLD.cupom_conferencia THEN
      INSERT INTO public.abastecimento_alerta_historico (alerta_id, acao, detalhe)
      VALUES (NEW.id, 'cupom', jsonb_build_object('arquivo', NEW.cupom_conferencia->>'arquivo', 'divergencias', NEW.cupom_conferencia->'divergencias'));
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER abast_alerta_log AFTER INSERT OR UPDATE ON public.abastecimento_alertas FOR EACH ROW EXECUTE FUNCTION public.tg_abast_alerta_log();
CREATE TRIGGER abast_nota_log AFTER INSERT ON public.abastecimento_alerta_notas FOR EACH ROW EXECUTE FUNCTION public.tg_abast_alerta_log();

-- Transições permitidas (espelho de src/lib/alerta-abastecimento.ts)
CREATE OR REPLACE FUNCTION public.alerta_abastecimento_status(_alerta uuid, _status text, _nota text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE atual text; ok boolean;
BEGIN
  IF NOT public.sgg_pode(auth.uid()) THEN RAISE EXCEPTION 'Sem permissão para tratar alertas de abastecimento.'; END IF;
  SELECT x.status INTO atual FROM public.abastecimento_alertas x JOIN public.frota_abastecimentos a ON a.id = x.abastecimento_id
   WHERE x.id = _alerta AND public.filial_visivel(auth.uid(), a.filial_id) FOR UPDATE OF x;
  IF atual IS NULL THEN RAISE EXCEPTION 'Alerta não encontrado ou sem acesso.'; END IF;
  ok := (atual = 'aberto' AND _status IN ('em_investigacao','procedente','improcedente'))
     OR (atual = 'em_investigacao' AND _status IN ('aberto','procedente','improcedente'))
     OR (atual = 'procedente' AND _status IN ('resolvido','em_investigacao'))
     OR (atual IN ('improcedente','resolvido') AND _status = 'em_investigacao');
  IF NOT ok THEN RAISE EXCEPTION 'Mudança de % para % não permitida.', atual, _status; END IF;
  IF (_status IN ('procedente','improcedente','resolvido') OR atual IN ('improcedente','resolvido'))
     AND length(btrim(coalesce(_nota, ''))) < 5 THEN
    RAISE EXCEPTION 'Informe uma justificativa (mínimo 5 caracteres).';
  END IF;
  PERFORM set_config('app.alerta_nota', coalesce(btrim(_nota), ''), true);
  UPDATE public.abastecimento_alertas SET status = _status, updated_at = now() WHERE id = _alerta;
  PERFORM set_config('app.alerta_nota', '', true);
  RETURN _status;
END $$;
REVOKE ALL ON FUNCTION public.alerta_abastecimento_status(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.alerta_abastecimento_status(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.alerta_abastecimento_cupom(_alerta uuid, _conferencia jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.sgg_pode(auth.uid()) THEN RAISE EXCEPTION 'Sem permissão para tratar alertas de abastecimento.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.abastecimento_alertas x JOIN public.frota_abastecimentos a ON a.id = x.abastecimento_id
     WHERE x.id = _alerta AND public.filial_visivel(auth.uid(), a.filial_id)) THEN
    RAISE EXCEPTION 'Alerta não encontrado ou sem acesso.';
  END IF;
  UPDATE public.abastecimento_alertas SET cupom_conferencia = _conferencia, cupom_conferido_em = now(), updated_at = now() WHERE id = _alerta;
END $$;
REVOKE ALL ON FUNCTION public.alerta_abastecimento_cupom(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.alerta_abastecimento_cupom(uuid, jsonb) TO authenticated;