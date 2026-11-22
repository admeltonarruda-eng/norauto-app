CREATE TABLE public.rp_abastecimento_detalhes(
  abastecimento_id uuid PRIMARY KEY REFERENCES public.frota_abastecimentos(id) ON DELETE CASCADE,
  filial_id uuid, hora time, preco_litro numeric(12,3) CHECK (preco_litro > 0), desconto numeric(12,2) NOT NULL DEFAULT 0 CHECK (desconto >= 0),
  tipo text CHECK (tipo IN ('completo','parcial')), forma_pagamento text CHECK (char_length(forma_pagamento) <= 40),
  horimetro numeric(12,1) CHECK (horimetro >= 0), nota_serie text CHECK (char_length(nota_serie) <= 10),
  chave_acesso text CHECK (chave_acesso ~ '^[0-9]{44}$'), cupom_path text, cupom_sha256 text CHECK (cupom_sha256 ~ '^[0-9a-f]{64}$'),
  observacao text CHECK (char_length(observacao) <= 1000),
  lancado_por uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX rp_det_chave_idx ON public.rp_abastecimento_detalhes(chave_acesso) WHERE chave_acesso IS NOT NULL;
CREATE INDEX rp_det_sha_idx ON public.rp_abastecimento_detalhes(cupom_sha256) WHERE cupom_sha256 IS NOT NULL;
GRANT SELECT, INSERT ON public.rp_abastecimento_detalhes TO authenticated;
GRANT ALL ON public.rp_abastecimento_detalhes TO service_role;
ALTER TABLE public.rp_abastecimento_detalhes ENABLE ROW LEVEL SECURITY;
CREATE POLICY rp_det_ver ON public.rp_abastecimento_detalhes FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.frota_abastecimentos f WHERE f.id = abastecimento_id));
CREATE POLICY rp_det_inserir ON public.rp_abastecimento_detalhes FOR INSERT TO authenticated WITH CHECK (lancado_por = auth.uid() AND EXISTS (SELECT 1 FROM public.frota_abastecimentos f WHERE f.id = abastecimento_id AND f.lancado_por = auth.uid()));
CREATE TRIGGER rp_det_imutavel BEFORE UPDATE OR DELETE ON public.rp_abastecimento_detalhes FOR EACH ROW EXECUTE FUNCTION public.rp_imutavel();
CREATE TRIGGER rp_det_aud AFTER INSERT ON public.rp_abastecimento_detalhes FOR EACH ROW EXECUTE FUNCTION public.rp_auditar();

CREATE POLICY "rp_cupons_enviar" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'rp-cupons' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "rp_cupons_ler" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'rp-cupons' AND ((storage.foldername(name))[1] = auth.uid()::text OR public.rp_gestor(auth.uid()) OR public.has_role(auth.uid(),'gestor') OR public.has_role(auth.uid(),'fiscal') OR public.has_role(auth.uid(),'analista')));