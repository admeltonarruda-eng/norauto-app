CREATE TABLE public.manut_cliente_placas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL,
  email_normalizado text NOT NULL,
  veiculo_id uuid NOT NULL REFERENCES public.manut_veiculos(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (contract_id, email_normalizado, veiculo_id)
);
CREATE INDEX manut_cliente_placas_veiculo ON public.manut_cliente_placas(veiculo_id);
GRANT ALL ON public.manut_cliente_placas TO service_role;
ALTER TABLE public.manut_cliente_placas ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.manut_cliente_placas IS 'Placas que cada e-mail verificado da área do cliente escolheu para receber avisos de manutenção; acesso só pelo servidor.';