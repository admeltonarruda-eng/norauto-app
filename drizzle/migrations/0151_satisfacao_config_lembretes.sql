CREATE TABLE public.manut_satisfacao_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid UNIQUE REFERENCES public.contracts(id) ON DELETE CASCADE,
  perguntas jsonb,
  intervalo_dias integer NOT NULL DEFAULT 30 CHECK (intervalo_dias BETWEEN 7 AND 365),
  nota_critica integer NOT NULL DEFAULT 2 CHECK (nota_critica BETWEEN 1 AND 4),
  nps_critico integer NOT NULL DEFAULT 6 CHECK (nps_critico BETWEEN 0 AND 9),
  lembrete_ativo boolean NOT NULL DEFAULT true,
  lembrete_intervalo_dias integer NOT NULL DEFAULT 7 CHECK (lembrete_intervalo_dias BETWEEN 3 AND 60),
  lembrete_max integer NOT NULL DEFAULT 2 CHECK (lembrete_max BETWEEN 0 AND 5),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX manut_satisfacao_config_padrao ON public.manut_satisfacao_config ((contract_id IS NULL)) WHERE contract_id IS NULL;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.manut_satisfacao_config TO authenticated;
GRANT ALL ON public.manut_satisfacao_config TO service_role;
ALTER TABLE public.manut_satisfacao_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Vê configuração de satisfação" ON public.manut_satisfacao_config FOR SELECT TO authenticated
  USING (contract_id IS NULL OR EXISTS (SELECT 1 FROM public.contracts c WHERE c.id = contract_id));
CREATE POLICY "Admin e gerente geral configuram satisfação" ON public.manut_satisfacao_config FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral'))
  WITH CHECK ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral')) AND updated_by = auth.uid());

CREATE TABLE public.manut_satisfacao_lembretes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL,
  email text NOT NULL,
  status text NOT NULL,
  erro text,
  enviado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX manut_satisfacao_lembretes_email ON public.manut_satisfacao_lembretes(contract_id, email, enviado_em DESC);
GRANT ALL ON public.manut_satisfacao_lembretes TO service_role;
ALTER TABLE public.manut_satisfacao_lembretes ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.manut_satisfacao_lembretes IS 'Lembretes de avaliação enviados aos clientes; acesso só pelo servidor.';

INSERT INTO public.manut_satisfacao_config (contract_id) VALUES (NULL);