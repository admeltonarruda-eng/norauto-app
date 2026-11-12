CREATE TABLE public.frota_doc_tipos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL CHECK (length(trim(nome)) >= 2),
  validade_meses integer CHECK (validade_meses IS NULL OR validade_meses BETWEEN 1 AND 120),
  aviso_dias integer NOT NULL DEFAULT 30 CHECK (aviso_dias BETWEEN 0 AND 365),
  obrigatorio boolean NOT NULL DEFAULT false,
  aplica_tipos text[],
  referencia text,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX frota_doc_tipos_nome_unico ON public.frota_doc_tipos (lower(trim(nome)));
GRANT SELECT, INSERT, UPDATE ON public.frota_doc_tipos TO authenticated;
GRANT ALL ON public.frota_doc_tipos TO service_role;
ALTER TABLE public.frota_doc_tipos ENABLE ROW LEVEL SECURITY;
CREATE POLICY frota_doc_tipos_ler ON public.frota_doc_tipos FOR SELECT TO authenticated USING ((SELECT public.sgg_pode(auth.uid())));
CREATE POLICY frota_doc_tipos_incluir ON public.frota_doc_tipos FOR INSERT TO authenticated WITH CHECK ((SELECT public.sgg_pode(auth.uid())));
CREATE POLICY frota_doc_tipos_editar ON public.frota_doc_tipos FOR UPDATE TO authenticated USING ((SELECT public.sgg_pode(auth.uid()))) WITH CHECK ((SELECT public.sgg_pode(auth.uid())));

INSERT INTO public.frota_doc_tipos (nome, validade_meses, aviso_dias, obrigatorio, aplica_tipos, referencia) VALUES
 ('CRLV — licenciamento anual', 12, 30, true, NULL, 'CTB arts. 130 e 131'),
 ('Laudo de opacidade (fumaça preta)', 12, 30, true, ARRAY['ÔNIBUS','MICROÔNIBUS','VAN','PICK-UP','UTILITÁRIO'], 'Res. CONAMA 418/2009 · veículos a diesel'),
 ('Cronotacógrafo — verificação INMETRO', 24, 45, true, ARRAY['ÔNIBUS','MICROÔNIBUS'], 'CTB art. 105 II · Portaria INMETRO'),
 ('Autorização de fretamento (ANTT / órgão estadual)', 12, 45, false, ARRAY['ÔNIBUS','MICROÔNIBUS','VAN'], 'Res. ANTT 4.777/2015'),
 ('Seguro APP / RC passageiros', 12, 30, false, ARRAY['ÔNIBUS','MICROÔNIBUS','VAN'], 'Res. ANTT 4.777/2015'),
 ('Apólice de seguro do veículo', 12, 30, false, NULL, NULL),
 ('Vistoria / inspeção de segurança veicular', 12, 30, false, NULL, 'Órgão gestor ou cliente'),
 ('Extintor de incêndio', 12, 30, false, NULL, 'Res. CONTRAN 556/2015'),
 ('Liberação de acesso do cliente (vistoria do cliente)', 12, 30, false, NULL, 'Exigência contratual do cliente');

CREATE TABLE public.frota_veiculo_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  veiculo_id uuid NOT NULL REFERENCES public.manut_veiculos(id) ON DELETE CASCADE,
  tipo_id uuid NOT NULL REFERENCES public.frota_doc_tipos(id),
  numero text,
  emissor text,
  emissao date,
  validade date,
  arquivo_path text,
  arquivo_nome text,
  observacoes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT frota_veiculo_documentos_datas CHECK (validade IS NULL OR emissao IS NULL OR validade >= emissao)
);
CREATE INDEX frota_veiculo_documentos_veiculo ON public.frota_veiculo_documentos (veiculo_id, tipo_id);
CREATE INDEX frota_veiculo_documentos_validade ON public.frota_veiculo_documentos (validade);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.frota_veiculo_documentos TO authenticated;
GRANT ALL ON public.frota_veiculo_documentos TO service_role;
ALTER TABLE public.frota_veiculo_documentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY frota_veiculo_documentos_acesso ON public.frota_veiculo_documentos FOR ALL TO authenticated
  USING ((SELECT public.sgg_pode(auth.uid())) AND EXISTS (SELECT 1 FROM public.manut_veiculos v WHERE v.id = veiculo_id))
  WITH CHECK ((SELECT public.sgg_pode(auth.uid())) AND EXISTS (SELECT 1 FROM public.manut_veiculos v WHERE v.id = veiculo_id));

CREATE POLICY frota_documentos_arquivos_ler ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'frota-documentos' AND public.sgg_pode(auth.uid())
    AND EXISTS (SELECT 1 FROM public.manut_veiculos v WHERE v.id::text = (storage.foldername(name))[1]));
CREATE POLICY frota_documentos_arquivos_enviar ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'frota-documentos' AND public.sgg_pode(auth.uid())
    AND EXISTS (SELECT 1 FROM public.manut_veiculos v WHERE v.id::text = (storage.foldername(name))[1]));
CREATE POLICY frota_documentos_arquivos_excluir ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'frota-documentos' AND public.sgg_pode(auth.uid())
    AND EXISTS (SELECT 1 FROM public.manut_veiculos v WHERE v.id::text = (storage.foldername(name))[1]));