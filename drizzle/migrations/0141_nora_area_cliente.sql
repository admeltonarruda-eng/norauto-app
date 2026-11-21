ALTER TABLE public.contracts ADD COLUMN IF NOT EXISTS cliente_emails_autorizadores text[] NOT NULL DEFAULT '{}';

CREATE TABLE public.manut_os_avaliacoes_cliente (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  os_id uuid NOT NULL REFERENCES public.manut_os(id) ON DELETE CASCADE,
  contract_id uuid,
  sessao_id uuid,
  email text,
  nota int NOT NULL CHECK (nota BETWEEN 1 AND 5),
  comentario text,
  ip text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (os_id)
);
CREATE TABLE public.manut_os_pedidos_copia (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  os_id uuid NOT NULL REFERENCES public.manut_os(id) ON DELETE CASCADE,
  contract_id uuid,
  sessao_id uuid,
  email text,
  ip text,
  created_at timestamptz NOT NULL DEFAULT now(),
  atendido_em timestamptz,
  atendido_por uuid
);
CREATE TABLE public.manut_os_autorizacoes_cliente (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  os_id uuid NOT NULL REFERENCES public.manut_os(id) ON DELETE CASCADE,
  contract_id uuid,
  sessao_id uuid,
  email text NOT NULL,
  decisao text NOT NULL CHECK (decisao IN ('autorizada','recusada')),
  motivo text,
  valor_exibido numeric,
  ip text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (decisao = 'autorizada' OR length(trim(coalesce(motivo,''))) >= 3)
);

GRANT SELECT ON public.manut_os_avaliacoes_cliente, public.manut_os_autorizacoes_cliente TO authenticated;
GRANT SELECT, UPDATE (atendido_em, atendido_por) ON public.manut_os_pedidos_copia TO authenticated;
GRANT ALL ON public.manut_os_avaliacoes_cliente, public.manut_os_pedidos_copia, public.manut_os_autorizacoes_cliente TO service_role;

ALTER TABLE public.manut_os_avaliacoes_cliente ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manut_os_pedidos_copia ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manut_os_autorizacoes_cliente ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Vê avaliações das O.S. visíveis" ON public.manut_os_avaliacoes_cliente FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = os_id));
CREATE POLICY "Vê autorizações das O.S. visíveis" ON public.manut_os_autorizacoes_cliente FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = os_id));
CREATE POLICY "Vê pedidos de cópia das O.S. visíveis" ON public.manut_os_pedidos_copia FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = os_id));
CREATE POLICY "Marca pedido de cópia atendido" ON public.manut_os_pedidos_copia FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = os_id))
  WITH CHECK (atendido_por = auth.uid());

CREATE OR REPLACE FUNCTION public.manut_autorizacao_cliente_imutavel() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN RAISE EXCEPTION 'Autorizações e avaliações do cliente não podem ser alteradas ou apagadas.'; END $$;
REVOKE EXECUTE ON FUNCTION public.manut_autorizacao_cliente_imutavel() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER autorizacao_cliente_imutavel BEFORE UPDATE OR DELETE ON public.manut_os_autorizacoes_cliente
  FOR EACH ROW WHEN (pg_trigger_depth() = 0) EXECUTE FUNCTION public.manut_autorizacao_cliente_imutavel();
CREATE TRIGGER avaliacao_cliente_imutavel BEFORE UPDATE ON public.manut_os_avaliacoes_cliente
  FOR EACH ROW EXECUTE FUNCTION public.manut_autorizacao_cliente_imutavel();