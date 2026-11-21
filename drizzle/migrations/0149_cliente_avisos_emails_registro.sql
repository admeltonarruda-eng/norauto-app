CREATE TABLE public.manut_cliente_avisos_emails (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL,
  dono_email text NOT NULL,
  email text NOT NULL,
  codigo_hash text,
  codigo_expira_em timestamptz,
  tentativas integer NOT NULL DEFAULT 0,
  confirmado_em timestamptz,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (contract_id, dono_email, email)
);
GRANT ALL ON public.manut_cliente_avisos_emails TO service_role;
ALTER TABLE public.manut_cliente_avisos_emails ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.manut_cliente_avisos_emails IS 'E-mails de destino dos avisos de manutenção escolhidos por cada e-mail verificado (linha com email = dono_email e ativo=false desliga o próprio); acesso só pelo servidor.';

ALTER TABLE public.manut_cliente_avisos_enviados
  ADD COLUMN status text NOT NULL DEFAULT 'enviado',
  ADD COLUMN erro text,
  ADD COLUMN dono_email text;
CREATE INDEX manut_cliente_avisos_enviados_data ON public.manut_cliente_avisos_enviados(enviado_em DESC);
GRANT SELECT ON public.manut_cliente_avisos_enviados TO authenticated;
CREATE POLICY "Admin e gerente geral consultam avisos enviados" ON public.manut_cliente_avisos_enviados
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'gerente_geral'));