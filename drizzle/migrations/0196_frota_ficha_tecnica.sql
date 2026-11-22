CREATE TABLE public.frota_ficha_tecnica (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  modelo_chave text NOT NULL UNIQUE,
  modelo_texto text NOT NULL,
  tanque_l numeric,
  consumo_cidade_km_l numeric,
  consumo_estrada_km_l numeric,
  combustivel text,
  fonte text,
  origem text NOT NULL DEFAULT 'ia',
  situacao text NOT NULL DEFAULT 'sugerido' CHECK (situacao IN ('sugerido','aprovado','rejeitado')),
  aprovado_por uuid,
  aprovado_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.frota_ficha_tecnica TO authenticated;
GRANT ALL ON public.frota_ficha_tecnica TO service_role;
ALTER TABLE public.frota_ficha_tecnica ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ficha ver" ON public.frota_ficha_tecnica FOR SELECT TO authenticated USING (true);
CREATE POLICY "ficha gravar" ON public.frota_ficha_tecnica FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral'));
CREATE POLICY "ficha editar" ON public.frota_ficha_tecnica FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente_geral'));