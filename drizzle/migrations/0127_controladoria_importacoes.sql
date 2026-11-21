CREATE TABLE public.ctrl_importacoes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 modulo text NOT NULL CHECK (modulo IN ('mobilizacao','mensal','dre')),
 contract_id uuid NOT NULL REFERENCES public.contracts(id),
 filial_id uuid NOT NULL REFERENCES public.filiais(id),
 ano integer NOT NULL CHECK (ano BETWEEN 2000 AND 2100),
 nome_arquivo text NOT NULL,
 arquivo_hash text NOT NULL CHECK (arquivo_hash ~ '^[a-f0-9]{64}$'),
 arquivo_base64 text NOT NULL,
 workbook jsonb NOT NULL,
 mapeamento jsonb NOT NULL,
 observacoes text NOT NULL DEFAULT '',
 importado_por uuid,
 importado_em timestamptz NOT NULL DEFAULT now(),
 UNIQUE(modulo, contract_id, arquivo_hash),
 CHECK (octet_length(arquivo_base64) <= 7000000),
 CHECK (octet_length(workbook::text) <= 12000000)
);
GRANT SELECT, INSERT ON public.ctrl_importacoes TO authenticated;
GRANT ALL ON public.ctrl_importacoes TO service_role;
ALTER TABLE public.ctrl_importacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY ctrl_ler ON public.ctrl_importacoes FOR SELECT TO authenticated USING (
 public.tem_permissao(auth.uid(), 'controladoria_' || modulo, 'ver')
 AND public.contrato_filial_ok(auth.uid(), filial_id, contract_id)
);
CREATE POLICY ctrl_importar ON public.ctrl_importacoes FOR INSERT TO authenticated WITH CHECK (
 importado_por = auth.uid()
 AND public.tem_permissao(auth.uid(), 'controladoria_' || modulo, 'editar')
 AND EXISTS (SELECT 1 FROM public.contracts c WHERE c.id = contract_id AND c.filial_id = filial_id
 AND (public.ve_tudo(auth.uid()) OR c.filial_id IN (SELECT public.filiais_permitidas(auth.uid()))
 OR EXISTS (SELECT 1 FROM public.contract_filiais cf WHERE cf.contract_id = c.id AND cf.filial_id IN (SELECT public.filiais_permitidas(auth.uid())))))
);
CREATE INDEX ctrl_importacoes_lista ON public.ctrl_importacoes(modulo, contract_id, ano, importado_em DESC);
CREATE FUNCTION public.ctrl_carimbar_importacao() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE f uuid;
BEGIN
 SELECT filial_id INTO f FROM public.contracts WHERE id = NEW.contract_id;
 IF f IS NULL THEN RAISE EXCEPTION 'Contrato sem filial autorizada'; END IF;
 NEW.filial_id := f;
 NEW.importado_em := now();
 IF auth.uid() IS NOT NULL THEN NEW.importado_por := auth.uid(); END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.ctrl_carimbar_importacao() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ctrl_carimbar_importacao() TO service_role;
CREATE TRIGGER ctrl_importacao_carimbo BEFORE INSERT ON public.ctrl_importacoes FOR EACH ROW EXECUTE FUNCTION public.ctrl_carimbar_importacao();
COMMENT ON TABLE public.ctrl_importacoes IS 'Controladoria: importacoes imutaveis, arquivo e celulas originais; nenhuma escrita em modulos operacionais';
INSERT INTO public.permissoes_perfil (role, modulo, ver, editar, excluir, aprovar)
SELECT p.role, 'controladoria_' || m.modulo, p.ver, p.editar, false, p.aprovar
FROM public.permissoes_perfil p CROSS JOIN (VALUES ('mobilizacao'), ('mensal'), ('dre')) m(modulo)
WHERE p.modulo = 'financeiro'
ON CONFLICT (role, modulo) DO NOTHING;