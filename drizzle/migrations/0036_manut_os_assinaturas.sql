CREATE TABLE public.manut_os_assinaturas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  os_id uuid NOT NULL REFERENCES public.manut_os(id) ON DELETE CASCADE,
  papel text NOT NULL CHECK (papel IN ('mecanico','responsavel')),
  nome text NOT NULL CHECK (length(trim(nome)) >= 2),
  contato text,
  token text NOT NULL UNIQUE,
  expira_em timestamptz NOT NULL,
  criado_por uuid DEFAULT auth.uid(),
  criado_em timestamptz NOT NULL DEFAULT now(),
  assinado_em timestamptz,
  assinado_nome text,
  assinado_documento text,
  assinatura_png text,
  conteudo_hash text,
  ip text,
  user_agent text,
  revogado_em timestamptz,
  revogado_por uuid
);
CREATE INDEX manut_os_assinaturas_os_idx ON public.manut_os_assinaturas(os_id);
CREATE UNIQUE INDEX manut_os_assinaturas_uma_ativa ON public.manut_os_assinaturas(os_id, papel) WHERE revogado_em IS NULL;

GRANT SELECT, INSERT, UPDATE ON public.manut_os_assinaturas TO authenticated;
GRANT ALL ON public.manut_os_assinaturas TO service_role;
ALTER TABLE public.manut_os_assinaturas ENABLE ROW LEVEL SECURITY;

-- Mesma regra de acesso da O.S. (a O.S. já segue a filial do veículo).
CREATE POLICY manut_os_assinaturas_ler ON public.manut_os_assinaturas FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = manut_os_assinaturas.os_id));
CREATE POLICY manut_os_assinaturas_criar ON public.manut_os_assinaturas FOR INSERT TO authenticated
  WITH CHECK (assinado_em IS NULL AND assinatura_png IS NULL AND revogado_em IS NULL
    AND EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = manut_os_assinaturas.os_id AND o.status <> 'cancelada'));
CREATE POLICY manut_os_assinaturas_revogar ON public.manut_os_assinaturas FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = manut_os_assinaturas.os_id))
  WITH CHECK (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = manut_os_assinaturas.os_id));

-- Usuários do sistema só podem cancelar um link (revogar). A assinatura em si só é gravada pelo
-- servidor ao validar o link; depois de revogado ou assinado, os dados não mudam mais.
CREATE OR REPLACE FUNCTION public.tg_manut_os_assinaturas_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.revogado_em IS NOT NULL THEN
    RAISE EXCEPTION 'Este pedido de assinatura já foi cancelado.';
  END IF;
  IF NEW.os_id IS DISTINCT FROM OLD.os_id OR NEW.papel IS DISTINCT FROM OLD.papel OR NEW.token IS DISTINCT FROM OLD.token
     OR NEW.criado_por IS DISTINCT FROM OLD.criado_por OR NEW.criado_em IS DISTINCT FROM OLD.criado_em THEN
    RAISE EXCEPTION 'O pedido de assinatura não pode ser alterado.';
  END IF;
  IF current_user <> 'service_role' THEN
    IF NEW.nome IS DISTINCT FROM OLD.nome OR NEW.contato IS DISTINCT FROM OLD.contato OR NEW.expira_em IS DISTINCT FROM OLD.expira_em
       OR NEW.assinado_em IS DISTINCT FROM OLD.assinado_em OR NEW.assinado_nome IS DISTINCT FROM OLD.assinado_nome
       OR NEW.assinado_documento IS DISTINCT FROM OLD.assinado_documento OR NEW.assinatura_png IS DISTINCT FROM OLD.assinatura_png
       OR NEW.conteudo_hash IS DISTINCT FROM OLD.conteudo_hash OR NEW.ip IS DISTINCT FROM OLD.ip OR NEW.user_agent IS DISTINCT FROM OLD.user_agent THEN
      RAISE EXCEPTION 'A assinatura só pode ser registrada pelo link enviado ao assinante.';
    END IF;
    IF NEW.revogado_em IS NULL THEN
      RAISE EXCEPTION 'Use apenas o cancelamento do pedido de assinatura.';
    END IF;
    NEW.revogado_em := now();
    NEW.revogado_por := auth.uid();
  ELSIF OLD.assinado_em IS NOT NULL AND (NEW.assinado_em IS DISTINCT FROM OLD.assinado_em OR NEW.assinatura_png IS DISTINCT FROM OLD.assinatura_png
       OR NEW.conteudo_hash IS DISTINCT FROM OLD.conteudo_hash OR NEW.assinado_nome IS DISTINCT FROM OLD.assinado_nome) THEN
    RAISE EXCEPTION 'Assinatura já registrada não pode ser alterada.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER manut_os_assinaturas_guard BEFORE UPDATE ON public.manut_os_assinaturas
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_assinaturas_guard();

-- Gera (ou substitui) o link de assinatura de um papel da O.S. com as permissões do próprio usuário.
CREATE OR REPLACE FUNCTION public.manut_os_link_assinatura(_os_id uuid, _papel text, _nome text, _contato text DEFAULT NULL, _dias integer DEFAULT 7)
RETURNS public.manut_os_assinaturas
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE _r public.manut_os_assinaturas;
BEGIN
  IF _papel NOT IN ('mecanico','responsavel') THEN RAISE EXCEPTION 'Tipo de assinatura inválido.'; END IF;
  IF length(trim(coalesce(_nome,''))) < 2 THEN RAISE EXCEPTION 'Informe o nome de quem vai assinar.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.manut_os WHERE id = _os_id) THEN RAISE EXCEPTION 'O.S. não encontrada ou sem acesso.'; END IF;
  UPDATE public.manut_os_assinaturas SET revogado_em = now() WHERE os_id = _os_id AND papel = _papel AND revogado_em IS NULL;
  INSERT INTO public.manut_os_assinaturas (os_id, papel, nome, contato, token, expira_em)
  VALUES (_os_id, _papel, trim(_nome), nullif(trim(coalesce(_contato,'')), ''),
    replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
    now() + make_interval(days => greatest(1, least(coalesce(_dias, 7), 30))))
  RETURNING * INTO _r;
  RETURN _r;
END $$;
REVOKE EXECUTE ON FUNCTION public.manut_os_link_assinatura(uuid, text, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manut_os_link_assinatura(uuid, text, text, text, integer) TO authenticated;