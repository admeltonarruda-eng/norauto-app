CREATE TABLE public.epi_ca_base (
  ca text PRIMARY KEY,
  validade date,
  situacao text,
  cnpj text,
  fabricante text,
  equipamento text,
  descricao text,
  marca text,
  referencia text,
  cor text,
  aprovado_para text,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.epi_ca_base IS 'Cópia da base oficial de Certificados de Aprovação (CAEPI/MTE); só leitura para usuários.';
GRANT SELECT ON public.epi_ca_base TO authenticated;
GRANT ALL ON public.epi_ca_base TO service_role;
ALTER TABLE public.epi_ca_base ENABLE ROW LEVEL SECURITY;
CREATE POLICY epi_ca_base_ler ON public.epi_ca_base FOR SELECT TO authenticated USING (true);