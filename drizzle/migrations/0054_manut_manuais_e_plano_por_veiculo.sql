CREATE TABLE public.manut_manuais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE,
  nome text NOT NULL,
  montadora text,
  modelos text[] NOT NULL DEFAULT '{}',
  anos text,
  regime text NOT NULL DEFAULT 'normal' CHECK (regime IN ('normal','severo')),
  link_url text,
  arquivo_path text,
  arquivo_nome text,
  fonte text,
  confianca text NOT NULL DEFAULT 'media' CHECK (confianca IN ('alta','media','baixa')),
  pendencias text,
  status text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho','aprovado')),
  substitui_gerais boolean NOT NULL DEFAULT false,
  aprovado_por uuid,
  aprovado_por_nome text,
  aprovado_em timestamptz,
  observacoes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.manut_manuais TO authenticated;
GRANT ALL ON public.manut_manuais TO service_role;
ALTER TABLE public.manut_manuais ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_manuais_ler ON public.manut_manuais FOR SELECT TO authenticated USING ((SELECT public.sgg_pode(auth.uid())));
CREATE POLICY manut_manuais_ins ON public.manut_manuais FOR INSERT TO authenticated WITH CHECK (public.frota_pode_editar(auth.uid()));
CREATE POLICY manut_manuais_upd ON public.manut_manuais FOR UPDATE TO authenticated USING (public.frota_pode_editar(auth.uid())) WITH CHECK (public.frota_pode_editar(auth.uid()));

CREATE TABLE public.manut_manuais_historico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  manual_id uuid NOT NULL REFERENCES public.manut_manuais(id) ON DELETE CASCADE,
  acao text NOT NULL,
  detalhe text,
  usuario_id uuid,
  usuario_nome text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.manut_manuais_historico TO authenticated;
GRANT ALL ON public.manut_manuais_historico TO service_role;
ALTER TABLE public.manut_manuais_historico ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_manuais_historico_ler ON public.manut_manuais_historico FOR SELECT TO authenticated USING ((SELECT public.sgg_pode(auth.uid())));

CREATE OR REPLACE FUNCTION public.tg_manut_manuais_carimbo() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _nome text;
BEGIN
  SELECT coalesce(p.full_name, p.email) INTO _nome FROM public.profiles p WHERE p.id = auth.uid();
  NEW.updated_at := now();
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'aprovado' THEN NEW.aprovado_por := auth.uid(); NEW.aprovado_por_nome := _nome; NEW.aprovado_em := now(); END IF;
  ELSIF NEW.status = 'aprovado' AND OLD.status IS DISTINCT FROM 'aprovado' THEN
    NEW.aprovado_por := auth.uid(); NEW.aprovado_por_nome := _nome; NEW.aprovado_em := now();
  ELSIF NEW.status = 'rascunho' THEN
    NEW.aprovado_por := NULL; NEW.aprovado_por_nome := NULL; NEW.aprovado_em := NULL;
  ELSE
    NEW.aprovado_por := OLD.aprovado_por; NEW.aprovado_por_nome := OLD.aprovado_por_nome; NEW.aprovado_em := OLD.aprovado_em;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_manut_manuais_carimbo() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER manut_manuais_carimbo BEFORE INSERT OR UPDATE ON public.manut_manuais FOR EACH ROW EXECUTE FUNCTION public.tg_manut_manuais_carimbo();

CREATE OR REPLACE FUNCTION public.tg_manut_manuais_log() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _nome text; _acao text; _det text;
BEGIN
  SELECT coalesce(p.full_name, p.email) INTO _nome FROM public.profiles p WHERE p.id = auth.uid();
  IF TG_OP = 'INSERT' THEN _acao := 'cadastrado'; _det := NEW.nome;
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN _acao := CASE WHEN NEW.status = 'aprovado' THEN 'aprovado' ELSE 'voltou_rascunho' END; _det := NEW.observacoes;
  ELSIF NEW.substitui_gerais IS DISTINCT FROM OLD.substitui_gerais THEN _acao := 'substituicao'; _det := CASE WHEN NEW.substitui_gerais THEN 'substitui os planos gerais' ELSE 'soma aos planos gerais' END;
  ELSIF NEW.arquivo_path IS DISTINCT FROM OLD.arquivo_path THEN _acao := 'arquivo'; _det := NEW.arquivo_nome;
  ELSE _acao := 'editado'; _det := NULL;
  END IF;
  INSERT INTO public.manut_manuais_historico(manual_id, acao, detalhe, usuario_id, usuario_nome) VALUES (NEW.id, _acao, _det, auth.uid(), _nome);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_manut_manuais_log() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER manut_manuais_log AFTER INSERT OR UPDATE ON public.manut_manuais FOR EACH ROW EXECUTE FUNCTION public.tg_manut_manuais_log();

ALTER TABLE public.manut_planos ADD COLUMN manual_id uuid REFERENCES public.manut_manuais(id);
ALTER TABLE public.manut_planos ADD COLUMN substituido_por_manual boolean NOT NULL DEFAULT false;
ALTER TABLE public.manut_veiculos ADD COLUMN manual_id uuid REFERENCES public.manut_manuais(id);

UPDATE public.manut_planos SET substituido_por_manual = true
 WHERE codigo IN ('MA','M1','M2','LUB','LA','ZF','LUB5','LUBMIC','M1MIC','M2MIC','LAMIC','RE45','LA60RE','LA30','OT60','OTMIC20')
    OR codigo LIKE 'IV%';

CREATE TABLE public.manut_veiculo_planos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  veiculo_id uuid NOT NULL REFERENCES public.manut_veiculos(id) ON DELETE CASCADE,
  plano_codigo text NOT NULL,
  acao text NOT NULL CHECK (acao IN ('incluir','excluir','ajustar')),
  intervalo_km integer CHECK (intervalo_km IS NULL OR intervalo_km > 0),
  intervalo_meses integer CHECK (intervalo_meses IS NULL OR intervalo_meses > 0),
  motivo text NOT NULL CHECK (length(trim(motivo)) >= 5),
  usuario_id uuid DEFAULT auth.uid(),
  usuario_nome text,
  created_at timestamptz NOT NULL DEFAULT now(),
  removido_em timestamptz,
  removido_por_nome text,
  CHECK (acao <> 'ajustar' OR intervalo_km IS NOT NULL OR intervalo_meses IS NOT NULL)
);
CREATE UNIQUE INDEX manut_veiculo_planos_vigente ON public.manut_veiculo_planos (veiculo_id, plano_codigo) WHERE removido_em IS NULL;
GRANT SELECT, INSERT, UPDATE ON public.manut_veiculo_planos TO authenticated;
GRANT ALL ON public.manut_veiculo_planos TO service_role;
ALTER TABLE public.manut_veiculo_planos ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_veiculo_planos_ler ON public.manut_veiculo_planos FOR SELECT TO authenticated
  USING ((SELECT public.sgg_pode(auth.uid())) AND EXISTS (SELECT 1 FROM public.manut_veiculos v WHERE v.id = manut_veiculo_planos.veiculo_id));
CREATE POLICY manut_veiculo_planos_ins ON public.manut_veiculo_planos FOR INSERT TO authenticated
  WITH CHECK (public.frota_pode_editar(auth.uid()) AND EXISTS (SELECT 1 FROM public.manut_veiculos v WHERE v.id = manut_veiculo_planos.veiculo_id));
CREATE POLICY manut_veiculo_planos_upd ON public.manut_veiculo_planos FOR UPDATE TO authenticated
  USING (public.frota_pode_editar(auth.uid()) AND EXISTS (SELECT 1 FROM public.manut_veiculos v WHERE v.id = manut_veiculo_planos.veiculo_id))
  WITH CHECK (public.frota_pode_editar(auth.uid()));

-- Ajuste é evidência: só pode ser marcado como removido (quem e quando), nunca reescrito.
CREATE OR REPLACE FUNCTION public.tg_manut_veiculo_planos_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _nome text;
BEGIN
  SELECT coalesce(p.full_name, p.email) INTO _nome FROM public.profiles p WHERE p.id = auth.uid();
  IF TG_OP = 'INSERT' THEN
    NEW.usuario_id := coalesce(auth.uid(), NEW.usuario_id); NEW.usuario_nome := coalesce(_nome, NEW.usuario_nome);
    NEW.removido_em := NULL; NEW.removido_por_nome := NULL; NEW.created_at := now();
    RETURN NEW;
  END IF;
  IF OLD.removido_em IS NOT NULL THEN RAISE EXCEPTION 'Ajuste já removido não pode ser alterado.'; END IF;
  IF NEW.removido_em IS NULL THEN RAISE EXCEPTION 'Para mudar o ajuste, remova-o e cadastre outro.'; END IF;
  NEW.veiculo_id := OLD.veiculo_id; NEW.plano_codigo := OLD.plano_codigo; NEW.acao := OLD.acao;
  NEW.intervalo_km := OLD.intervalo_km; NEW.intervalo_meses := OLD.intervalo_meses; NEW.motivo := OLD.motivo;
  NEW.usuario_id := OLD.usuario_id; NEW.usuario_nome := OLD.usuario_nome; NEW.created_at := OLD.created_at;
  NEW.removido_em := now(); NEW.removido_por_nome := _nome;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_manut_veiculo_planos_guard() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER manut_veiculo_planos_guard BEFORE INSERT OR UPDATE ON public.manut_veiculo_planos FOR EACH ROW EXECUTE FUNCTION public.tg_manut_veiculo_planos_guard();

CREATE POLICY manut_manuais_arquivos_ler ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'manut-manuais' AND public.sgg_pode(auth.uid()));
CREATE POLICY manut_manuais_arquivos_incluir ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'manut-manuais' AND public.frota_pode_editar(auth.uid()));
CREATE POLICY manut_manuais_arquivos_excluir ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'manut-manuais' AND public.frota_pode_editar(auth.uid()));