CREATE TABLE public.nora_avaliacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  conversa_id uuid,
  msg_id text NOT NULL,
  nota smallint NOT NULL CHECK (nota IN (-1, 1)),
  comentario text,
  pergunta text,
  resposta text,
  orientacao text,
  orientacao_ativa boolean NOT NULL DEFAULT false,
  revisado_por uuid,
  revisado_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, msg_id)
);
GRANT SELECT, INSERT, UPDATE ON public.nora_avaliacoes TO authenticated;
GRANT ALL ON public.nora_avaliacoes TO service_role;
ALTER TABLE public.nora_avaliacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "aval_ver" ON public.nora_avaliacoes FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR orientacao_ativa OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "aval_criar" ON public.nora_avaliacoes FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND orientacao IS NULL AND NOT orientacao_ativa);
CREATE POLICY "aval_editar_admin" ON public.nora_avaliacoes FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.nora_preferencias (
  user_id uuid PRIMARY KEY DEFAULT auth.uid(),
  filial text,
  placas text,
  formato text,
  outras text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nora_preferencias TO authenticated;
GRANT ALL ON public.nora_preferencias TO service_role;
ALTER TABLE public.nora_preferencias ENABLE ROW LEVEL SECURITY;
CREATE POLICY "pref_propria" ON public.nora_preferencias FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE TABLE public.nora_instrucoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo text NOT NULL,
  texto text NOT NULL CHECK (length(texto) <= 2000),
  ativo boolean NOT NULL DEFAULT true,
  criado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.nora_instrucoes TO authenticated;
GRANT ALL ON public.nora_instrucoes TO service_role;
ALTER TABLE public.nora_instrucoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "instr_ler" ON public.nora_instrucoes FOR SELECT TO authenticated
  USING (ativo OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "instr_criar_admin" ON public.nora_instrucoes FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "instr_editar_admin" ON public.nora_instrucoes FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));