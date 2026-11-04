CREATE OR REPLACE FUNCTION public.frota_pode_editar(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id
    AND role IN ('admin','gestor','gerente_geral'))
$$;
GRANT EXECUTE ON FUNCTION public.frota_pode_editar(uuid) TO authenticated;

CREATE TABLE public.frota_modelos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  marca text NOT NULL,
  modelo text NOT NULL,
  versao text,
  categoria text NOT NULL,
  combustivel text,
  cambio text CHECK (cambio IN ('manual','automatico')),
  tracao text,
  motorizacao text,
  potencia_cv integer,
  lugares integer,
  especificacoes text[] NOT NULL DEFAULT '{}',
  situacao text NOT NULL DEFAULT 'em_revisao' CHECK (situacao IN ('em_revisao','aprovado')),
  aprovado_por uuid,
  aprovado_em timestamptz,
  ativo boolean NOT NULL DEFAULT true,
  observacoes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (marca, modelo, versao)
);

CREATE TABLE public.frota_vida_util (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  modelo_id uuid NOT NULL REFERENCES public.frota_modelos(id) ON DELETE CASCADE,
  sistema text NOT NULL,
  peca text NOT NULL,
  km integer CHECK (km IS NULL OR km > 0),
  meses integer CHECK (meses IS NULL OR meses > 0),
  observacao text,
  ordem integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (modelo_id, peca),
  CHECK (km IS NOT NULL OR meses IS NOT NULL)
);
CREATE INDEX frota_vida_util_modelo_idx ON public.frota_vida_util(modelo_id);

CREATE TABLE public.contrato_frota (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  modelo_id uuid NOT NULL REFERENCES public.frota_modelos(id) ON DELETE RESTRICT,
  item integer NOT NULL DEFAULT 1,
  descricao text NOT NULL,
  quantidade integer NOT NULL DEFAULT 1 CHECK (quantidade > 0),
  condicao text NOT NULL DEFAULT 'zero_km' CHECK (condicao IN ('zero_km','usado')),
  requisitos text[] NOT NULL DEFAULT '{}',
  km_mes_estimado integer CHECK (km_mes_estimado IS NULL OR km_mes_estimado > 0),
  observacoes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contrato_frota_contract_idx ON public.contrato_frota(contract_id);

CREATE TABLE public.contrato_frota_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  versao integer NOT NULL,
  numero text NOT NULL,
  minuta boolean NOT NULL DEFAULT false,
  signatario_nome text,
  signatario_cargo text,
  local_emissao text,
  conteudo jsonb NOT NULL,
  emitido_por uuid,
  emitido_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (contract_id, versao)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.frota_modelos TO authenticated;
GRANT ALL ON public.frota_modelos TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.frota_vida_util TO authenticated;
GRANT ALL ON public.frota_vida_util TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contrato_frota TO authenticated;
GRANT ALL ON public.contrato_frota TO service_role;
GRANT SELECT, INSERT ON public.contrato_frota_documentos TO authenticated;
GRANT ALL ON public.contrato_frota_documentos TO service_role;

ALTER TABLE public.frota_modelos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.frota_vida_util ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contrato_frota ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contrato_frota_documentos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "modelos leitura interna" ON public.frota_modelos FOR SELECT TO authenticated
  USING (public.sgg_pode(auth.uid()));
CREATE POLICY "modelos edicao" ON public.frota_modelos FOR INSERT TO authenticated
  WITH CHECK (public.frota_pode_editar(auth.uid()));
CREATE POLICY "modelos atualizacao" ON public.frota_modelos FOR UPDATE TO authenticated
  USING (public.frota_pode_editar(auth.uid())) WITH CHECK (public.frota_pode_editar(auth.uid()));
CREATE POLICY "modelos exclusao" ON public.frota_modelos FOR DELETE TO authenticated
  USING (public.frota_pode_editar(auth.uid()));

CREATE POLICY "vida util leitura interna" ON public.frota_vida_util FOR SELECT TO authenticated
  USING (public.sgg_pode(auth.uid()));
CREATE POLICY "vida util insercao" ON public.frota_vida_util FOR INSERT TO authenticated
  WITH CHECK (public.frota_pode_editar(auth.uid()));
CREATE POLICY "vida util atualizacao" ON public.frota_vida_util FOR UPDATE TO authenticated
  USING (public.frota_pode_editar(auth.uid())) WITH CHECK (public.frota_pode_editar(auth.uid()));
CREATE POLICY "vida util exclusao" ON public.frota_vida_util FOR DELETE TO authenticated
  USING (public.frota_pode_editar(auth.uid()));

CREATE POLICY "frota contrato leitura" ON public.contrato_frota FOR SELECT TO authenticated
  USING (public.sgg_pode(auth.uid()) AND public.contrato_na_filial(auth.uid(), contract_id));
CREATE POLICY "frota contrato insercao" ON public.contrato_frota FOR INSERT TO authenticated
  WITH CHECK (public.frota_pode_editar(auth.uid()) AND public.contrato_na_filial(auth.uid(), contract_id));
CREATE POLICY "frota contrato atualizacao" ON public.contrato_frota FOR UPDATE TO authenticated
  USING (public.frota_pode_editar(auth.uid()) AND public.contrato_na_filial(auth.uid(), contract_id))
  WITH CHECK (public.frota_pode_editar(auth.uid()) AND public.contrato_na_filial(auth.uid(), contract_id));
CREATE POLICY "frota contrato exclusao" ON public.contrato_frota FOR DELETE TO authenticated
  USING (public.frota_pode_editar(auth.uid()) AND public.contrato_na_filial(auth.uid(), contract_id));

CREATE POLICY "documentos frota leitura" ON public.contrato_frota_documentos FOR SELECT TO authenticated
  USING (public.sgg_pode(auth.uid()) AND public.contrato_na_filial(auth.uid(), contract_id));
CREATE POLICY "documentos frota emissao" ON public.contrato_frota_documentos FOR INSERT TO authenticated
  WITH CHECK (public.frota_pode_editar(auth.uid()) AND public.contrato_na_filial(auth.uid(), contract_id) AND emitido_por = auth.uid());

-- Qualquer mudança na tabela de vida útil devolve o modelo para revisão (precisa nova aprovação).
CREATE OR REPLACE FUNCTION public.frota_vida_util_reabre_modelo()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.frota_modelos
     SET situacao = 'em_revisao', aprovado_por = NULL, aprovado_em = NULL
   WHERE id = COALESCE(NEW.modelo_id, OLD.modelo_id) AND situacao = 'aprovado';
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE TRIGGER frota_vida_util_reabre AFTER INSERT OR UPDATE OR DELETE ON public.frota_vida_util
  FOR EACH ROW EXECUTE FUNCTION public.frota_vida_util_reabre_modelo();

-- Aprovação só por quem pode editar, sempre carimbada com quem aprovou.
CREATE OR REPLACE FUNCTION public.frota_modelos_carimbo_aprovacao()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.situacao = 'aprovado' AND (OLD.situacao IS DISTINCT FROM 'aprovado') THEN
    NEW.aprovado_por := auth.uid();
    NEW.aprovado_em := now();
  ELSIF NEW.situacao = 'em_revisao' THEN
    NEW.aprovado_por := NULL;
    NEW.aprovado_em := NULL;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER frota_modelos_aprovacao BEFORE UPDATE ON public.frota_modelos
  FOR EACH ROW EXECUTE FUNCTION public.frota_modelos_carimbo_aprovacao();

CREATE TRIGGER frota_modelos_touch BEFORE UPDATE ON public.frota_modelos
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER frota_vida_util_touch BEFORE UPDATE ON public.frota_vida_util
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER contrato_frota_touch BEFORE UPDATE ON public.contrato_frota
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();