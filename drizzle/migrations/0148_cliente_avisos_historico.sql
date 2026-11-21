CREATE TABLE public.manut_cliente_avisos_enviados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL,
  email_normalizado text NOT NULL,
  veiculo_id uuid NOT NULL,
  placa text NOT NULL,
  agendamento_id uuid,
  plano text,
  situacao text NOT NULL,
  km_previsto numeric,
  data_prevista date,
  enviado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX manut_cliente_avisos_enviados_email ON public.manut_cliente_avisos_enviados(contract_id, email_normalizado, enviado_em DESC);
GRANT ALL ON public.manut_cliente_avisos_enviados TO service_role;
ALTER TABLE public.manut_cliente_avisos_enviados ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.manut_cliente_avisos_enviados IS 'Histórico dos avisos de manutenção enviados por e-mail ao cliente; acesso só pelo servidor.';