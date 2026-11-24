CREATE TABLE public.produto_classificacoes (
  nome_norm text PRIMARY KEY,
  nome_original text NOT NULL,
  padrao text NOT NULL CHECK (padrao IN ('Diesel S10','Diesel S500','Arla 32','Gasolina','Álcool','Elétrico','Óleos e aditivos')),
  classificado_por uuid DEFAULT auth.uid(),
  classificado_por_nome text,
  classificado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.produto_classificacoes_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome_norm text NOT NULL,
  padrao_anterior text,
  padrao_novo text NOT NULL,
  usuario uuid,
  usuario_nome text,
  em timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.produto_classificacoes TO authenticated;
GRANT ALL ON public.produto_classificacoes TO service_role;
GRANT SELECT ON public.produto_classificacoes_log TO authenticated;
GRANT ALL ON public.produto_classificacoes_log TO service_role;
ALTER TABLE public.produto_classificacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.produto_classificacoes_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY prod_class_ver ON public.produto_classificacoes FOR SELECT TO authenticated USING (true);
CREATE POLICY prod_class_inserir ON public.produto_classificacoes FOR INSERT TO authenticated WITH CHECK (public.frota_pode_editar((SELECT auth.uid())) AND classificado_por = (SELECT auth.uid()));
CREATE POLICY prod_class_alterar ON public.produto_classificacoes FOR UPDATE TO authenticated USING (public.frota_pode_editar((SELECT auth.uid()))) WITH CHECK (public.frota_pode_editar((SELECT auth.uid())) AND classificado_por = (SELECT auth.uid()));
CREATE POLICY prod_class_log_ver ON public.produto_classificacoes_log FOR SELECT TO authenticated USING (public.frota_pode_editar((SELECT auth.uid())));
CREATE OR REPLACE FUNCTION public.produto_classificacoes_registrar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.classificado_em := now();
  INSERT INTO public.produto_classificacoes_log(nome_norm, padrao_anterior, padrao_novo, usuario, usuario_nome)
  VALUES (NEW.nome_norm, CASE WHEN TG_OP='UPDATE' THEN OLD.padrao END, NEW.padrao, NEW.classificado_por, NEW.classificado_por_nome);
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.produto_classificacoes_registrar() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER produto_classificacoes_log_trg BEFORE INSERT OR UPDATE ON public.produto_classificacoes FOR EACH ROW EXECUTE FUNCTION public.produto_classificacoes_registrar();