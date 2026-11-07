CREATE TABLE public.escala_modelos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
 nome text NOT NULL CHECK (length(btrim(nome)) BETWEEN 1 AND 100),
 padrao text NOT NULL CHECK (padrao = 'sob_demanda' OR padrao ~ '^[1-9][0-9]*x[1-9][0-9]*$'),
 tipo text NOT NULL DEFAULT 'turno' CHECK (tipo IN ('turno','adm','eventual')),
 folgas_semana integer[] NOT NULL DEFAULT '{}',
 horarios jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(horarios) = 'array'),
 convencao_coletiva boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.escala_modelos TO authenticated;
GRANT ALL ON public.escala_modelos TO service_role;
ALTER TABLE public.escala_modelos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "modelos de escala por contrato e filial" ON public.escala_modelos FOR ALL TO authenticated USING (public.sgg_pode(auth.uid()) AND public.contrato_na_filial(auth.uid(), contract_id)) WITH CHECK (public.sgg_pode(auth.uid()) AND public.contrato_na_filial(auth.uid(), contract_id));
CREATE UNIQUE INDEX escala_modelos_nome_contrato ON public.escala_modelos (contract_id, lower(btrim(nome)));
ALTER TABLE public.escalas ADD COLUMN modelo_nome text;
COMMENT ON COLUMN public.escalas.modelo_nome IS 'Nome do modelo no momento da escolha; configurações são copiadas, nunca vinculadas dinamicamente.';