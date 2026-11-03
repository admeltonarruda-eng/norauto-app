CREATE OR REPLACE FUNCTION public.sgg_pode(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id
    AND role IN ('admin','gestor','fiscal','analista','gerente_geral'))
$$;
GRANT EXECUTE ON FUNCTION public.sgg_pode(uuid) TO authenticated;

CREATE TABLE public.sgg_colaboradores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  cpf text UNIQUE,
  funcao text,
  contract_id uuid REFERENCES public.contracts(id) ON DELETE SET NULL,
  admissao date,
  cnh_numero text,
  cnh_categoria text,
  cnh_ear boolean NOT NULL DEFAULT false,
  ativo boolean NOT NULL DEFAULT true,
  observacoes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.sgg_veiculos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  placa text NOT NULL UNIQUE,
  modelo text,
  ano integer,
  tipo text NOT NULL DEFAULT 'passageiros' CHECK (tipo IN ('passageiros','leve','utilitario','pesado')),
  capacidade integer,
  renavam text,
  contract_id uuid REFERENCES public.contracts(id) ON DELETE SET NULL,
  ativo boolean NOT NULL DEFAULT true,
  observacoes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.sgg_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escopo text NOT NULL CHECK (escopo IN ('empresa','colaborador','veiculo')),
  tipo text NOT NULL,
  contract_id uuid REFERENCES public.contracts(id) ON DELETE SET NULL,
  colaborador_id uuid REFERENCES public.sgg_colaboradores(id) ON DELETE CASCADE,
  veiculo_id uuid REFERENCES public.sgg_veiculos(id) ON DELETE CASCADE,
  emissao date,
  validade date,
  resultado text,
  arquivo_path text,
  arquivo_nome text,
  observacoes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((escopo = 'colaborador') = (colaborador_id IS NOT NULL)),
  CHECK ((escopo = 'veiculo') = (veiculo_id IS NOT NULL))
);
CREATE INDEX sgg_documentos_colab_idx ON public.sgg_documentos(colaborador_id);
CREATE INDEX sgg_documentos_veic_idx ON public.sgg_documentos(veiculo_id);

CREATE TABLE public.sgg_checklist_modelos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente text,
  nome text NOT NULL,
  descricao text,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.sgg_checklist_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  modelo_id uuid NOT NULL REFERENCES public.sgg_checklist_modelos(id) ON DELETE CASCADE,
  ordem integer NOT NULL DEFAULT 0,
  categoria text NOT NULL DEFAULT 'Geral',
  pergunta text NOT NULL,
  obrigatorio boolean NOT NULL DEFAULT false,
  peso numeric NOT NULL DEFAULT 1 CHECK (peso > 0),
  referencia text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sgg_checklist_itens_modelo_idx ON public.sgg_checklist_itens(modelo_id);

CREATE TABLE public.sgg_auditorias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  modelo_id uuid REFERENCES public.sgg_checklist_modelos(id) ON DELETE SET NULL,
  modelo_nome text,
  data date NOT NULL DEFAULT CURRENT_DATE,
  auditor text,
  tipo text NOT NULL DEFAULT 'cliente' CHECK (tipo IN ('cliente','interna')),
  status text NOT NULL DEFAULT 'em_andamento' CHECK (status IN ('em_andamento','concluida')),
  nota numeric,
  resultado text,
  observacoes text,
  concluida_em timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.sgg_auditoria_respostas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auditoria_id uuid NOT NULL REFERENCES public.sgg_auditorias(id) ON DELETE CASCADE,
  item_id uuid REFERENCES public.sgg_checklist_itens(id) ON DELETE SET NULL,
  ordem integer NOT NULL DEFAULT 0,
  categoria text NOT NULL DEFAULT 'Geral',
  pergunta text NOT NULL,
  obrigatorio boolean NOT NULL DEFAULT false,
  peso numeric NOT NULL DEFAULT 1,
  referencia text,
  resultado text CHECK (resultado IN ('conforme','nao_conforme','na')),
  evidencia text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sgg_respostas_aud_idx ON public.sgg_auditoria_respostas(auditoria_id);

CREATE TABLE public.sgg_acoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auditoria_id uuid REFERENCES public.sgg_auditorias(id) ON DELETE CASCADE,
  resposta_id uuid UNIQUE REFERENCES public.sgg_auditoria_respostas(id) ON DELETE SET NULL,
  contract_id uuid REFERENCES public.contracts(id) ON DELETE SET NULL,
  descricao text NOT NULL,
  responsavel text,
  prazo date,
  status text NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','em_andamento','concluida')),
  concluida_em timestamptz,
  evidencia text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.sgg_colaboradores, public.sgg_veiculos, public.sgg_documentos,
  public.sgg_checklist_modelos, public.sgg_checklist_itens, public.sgg_auditorias, public.sgg_auditoria_respostas,
  public.sgg_acoes TO authenticated;
GRANT ALL ON public.sgg_colaboradores, public.sgg_veiculos, public.sgg_documentos,
  public.sgg_checklist_modelos, public.sgg_checklist_itens, public.sgg_auditorias, public.sgg_auditoria_respostas,
  public.sgg_acoes TO service_role;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['sgg_colaboradores','sgg_veiculos','sgg_documentos','sgg_checklist_modelos',
    'sgg_checklist_itens','sgg_auditorias','sgg_auditoria_respostas','sgg_acoes'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY "SGG equipe interna" ON public.%I FOR ALL TO authenticated USING (public.sgg_pode(auth.uid())) WITH CHECK (public.sgg_pode(auth.uid()))', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['sgg_colaboradores','sgg_veiculos','sgg_documentos','sgg_checklist_modelos',
    'sgg_auditorias','sgg_auditoria_respostas','sgg_acoes'] LOOP
    EXECUTE format('CREATE TRIGGER touch_%s BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at()', t, t);
  END LOOP;
END $$;

CREATE POLICY "SGG arquivos leitura" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'sgg-documentos' AND public.sgg_pode(auth.uid()));
CREATE POLICY "SGG arquivos envio" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'sgg-documentos' AND public.sgg_pode(auth.uid()));
CREATE POLICY "SGG arquivos exclusao" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'sgg-documentos' AND public.sgg_pode(auth.uid()));