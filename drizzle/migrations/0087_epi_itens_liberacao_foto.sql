ALTER TABLE public.epi_itens
  ADD COLUMN foto_path text,
  ADD COLUMN ca_situacao text,
  ADD COLUMN ca_fabricante text,
  ADD COLUMN ca_aprovado_para text,
  ADD COLUMN ca_conferido_em timestamptz,
  ADD COLUMN liberado boolean NOT NULL DEFAULT false,
  ADD COLUMN liberado_por uuid,
  ADD COLUMN liberado_por_nome text,
  ADD COLUMN liberado_em timestamptz,
  ADD COLUMN liberacao_obs text;

CREATE TABLE public.epi_liberacao_historico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL,
  item_nome text,
  acao text NOT NULL,
  motivo text,
  ca_numero text,
  ca_validade date,
  usuario_id uuid DEFAULT auth.uid(),
  usuario_nome text,
  criado_em timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.epi_liberacao_historico TO authenticated;
GRANT ALL ON public.epi_liberacao_historico TO service_role;
ALTER TABLE public.epi_liberacao_historico ENABLE ROW LEVEL SECURITY;
CREATE POLICY epi_lib_hist_ler ON public.epi_liberacao_historico FOR SELECT TO authenticated USING ((SELECT public.sgg_pode(auth.uid())));
CREATE INDEX epi_lib_hist_item ON public.epi_liberacao_historico (item_id, criado_em DESC);

CREATE OR REPLACE FUNCTION public.tg_epi_itens_liberacao()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date; _motivo text;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.liberado AND NEW.liberado AND (
       NEW.ca_numero IS DISTINCT FROM OLD.ca_numero OR NEW.ca_validade IS DISTINCT FROM OLD.ca_validade
    OR NEW.foto_path IS DISTINCT FROM OLD.foto_path OR NEW.nome IS DISTINCT FROM OLD.nome) THEN
    NEW.liberado := false;
    _motivo := 'Liberação retirada automaticamente: CA, validade, foto ou nome alterados.';
  END IF;
  IF NEW.liberado AND (TG_OP = 'INSERT' OR NOT OLD.liberado) THEN
    IF NEW.foto_path IS NULL THEN RAISE EXCEPTION 'Para liberar, anexe a foto do EPI.'; END IF;
    IF NEW.categoria = 'epi' THEN
      IF NEW.ca_numero IS NULL OR NEW.ca_numero = '' THEN RAISE EXCEPTION 'Para liberar um EPI, informe o nº do CA.'; END IF;
      IF NOT EXISTS (SELECT 1 FROM public.epi_ca_base b WHERE b.ca = ltrim(regexp_replace(NEW.ca_numero, '\D', '', 'g'), '0')) THEN
        RAISE EXCEPTION 'CA % não encontrado na base oficial do MTE.', NEW.ca_numero;
      END IF;
      IF NEW.ca_validade IS NULL OR NEW.ca_validade < _hoje THEN RAISE EXCEPTION 'CA vencido ou sem validade: não pode ser liberado.'; END IF;
    END IF;
    NEW.liberado_por := auth.uid();
    NEW.liberado_por_nome := public.epi_nome_usuario();
    NEW.liberado_em := now();
    INSERT INTO public.epi_liberacao_historico (item_id, item_nome, acao, motivo, ca_numero, ca_validade, usuario_nome)
    VALUES (NEW.id, NEW.nome, 'liberado', NEW.liberacao_obs, NEW.ca_numero, NEW.ca_validade, public.epi_nome_usuario());
  ELSIF TG_OP = 'UPDATE' AND OLD.liberado AND NOT NEW.liberado THEN
    INSERT INTO public.epi_liberacao_historico (item_id, item_nome, acao, motivo, ca_numero, ca_validade, usuario_nome)
    VALUES (NEW.id, NEW.nome, 'retirado', coalesce(_motivo, NEW.liberacao_obs), NEW.ca_numero, NEW.ca_validade, public.epi_nome_usuario());
    NEW.liberado_em := NULL; NEW.liberado_por := NULL; NEW.liberado_por_nome := NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_epi_itens_liberacao() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER epi_itens_liberacao BEFORE INSERT OR UPDATE ON public.epi_itens
  FOR EACH ROW EXECUTE FUNCTION public.tg_epi_itens_liberacao();

-- Confere todos os itens na base oficial: grava validade, situação, fabricante e aprovado para
CREATE OR REPLACE FUNCTION public.epi_conferir_cas()
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  UPDATE public.epi_itens i SET
    ca_validade = b.validade, ca_situacao = b.situacao, ca_fabricante = b.fabricante,
    ca_aprovado_para = left(b.aprovado_para, 500), ca_conferido_em = now(), updated_at = now()
  FROM public.epi_ca_base b
  WHERE i.categoria = 'epi' AND i.ca_numero IS NOT NULL
    AND b.ca = ltrim(regexp_replace(i.ca_numero, '\D', '', 'g'), '0');
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.epi_conferir_cas() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.epi_conferir_cas() TO authenticated;