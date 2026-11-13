-- Descontos e frete dos orçamentos da O.S. e da ordem de compra (controle e indicadores).
ALTER TABLE public.manut_os_orcamentos
  ADD COLUMN IF NOT EXISTS valor_desconto numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS valor_frete numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS desconto_origem text;
ALTER TABLE public.manut_os_orcamentos
  ADD CONSTRAINT manut_os_orcamentos_desconto_ok CHECK (valor_desconto >= 0 AND valor_desconto <= valor_pecas + valor_servicos),
  ADD CONSTRAINT manut_os_orcamentos_frete_ok CHECK (valor_frete >= 0),
  ADD CONSTRAINT manut_os_orcamentos_desconto_origem_ok CHECK (desconto_origem IS NULL OR desconto_origem IN ('lido','diferenca','manual'));
COMMENT ON COLUMN public.manut_os_orcamentos.valor_desconto IS 'Desconto total do orçamento (R$); valor_total = peças + serviços - desconto + frete.';
COMMENT ON COLUMN public.manut_os_orcamentos.desconto_origem IS 'lido = linha de desconto do orçamento; diferenca = soma dos itens menos o total impresso; manual = digitado.';

ALTER TABLE public.manut_os
  ADD COLUMN IF NOT EXISTS oc_desconto numeric(14,2) NOT NULL DEFAULT 0 CHECK (oc_desconto >= 0),
  ADD COLUMN IF NOT EXISTS oc_frete numeric(14,2) NOT NULL DEFAULT 0 CHECK (oc_frete >= 0);
COMMENT ON COLUMN public.manut_os.oc_desconto IS 'Desconto aprovado na ordem de compra (vem do orçamento escolhido).';
COMMENT ON COLUMN public.manut_os.oc_frete IS 'Frete aprovado na ordem de compra (vem do orçamento escolhido).';

-- O.S. concluída ou cancelada: desconto e frete aprovados ficam travados.
CREATE OR REPLACE FUNCTION public.tg_manut_os_oc_ajustes_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.status IN ('concluida','cancelada')
     AND (NEW.oc_desconto IS DISTINCT FROM OLD.oc_desconto OR NEW.oc_frete IS DISTINCT FROM OLD.oc_frete) THEN
    RAISE EXCEPTION 'A O.S. já está encerrada — desconto e frete da ordem de compra não podem mais ser alterados.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS manut_os_oc_ajustes_guard ON public.manut_os;
CREATE TRIGGER manut_os_oc_ajustes_guard BEFORE UPDATE OF oc_desconto, oc_frete ON public.manut_os
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_oc_ajustes_guard();

-- Escolher o orçamento: também leva o desconto e o frete do orçamento para a ordem de compra.
CREATE OR REPLACE FUNCTION public.manut_os_escolher_orcamento(_orcamento uuid, _justificativa text, _copiar_itens boolean DEFAULT true)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE _o public.manut_os_orcamentos; _num bigint; _oc text;
BEGIN
  SELECT * INTO _o FROM public.manut_os_orcamentos WHERE id = _orcamento;
  IF NOT FOUND THEN RAISE EXCEPTION 'Orçamento não encontrado.'; END IF;
  UPDATE public.manut_os SET orcamento_justificativa = NULLIF(btrim(COALESCE(_justificativa, '')), '') WHERE id = _o.os_id RETURNING numero INTO _num;
  UPDATE public.manut_os_orcamentos SET escolhido = false WHERE os_id = _o.os_id AND id <> _o.id AND escolhido;
  UPDATE public.manut_os_orcamentos SET escolhido = true WHERE id = _o.id;
  IF _copiar_itens THEN
    DELETE FROM public.manut_os_compra_itens WHERE os_id = _o.os_id;
    INSERT INTO public.manut_os_compra_itens (os_id, orcamento_id, tipo, codigo, descricao, quantidade, unidade, valor_unitario, ordem)
    SELECT _o.os_id, _o.id,
      CASE WHEN x->>'tipo' = 'servico' THEN 'servico' ELSE 'peca' END,
      NULLIF(x->>'codigo', ''),
      COALESCE(NULLIF(btrim(x->>'descricao'), ''), 'Item sem descrição'),
      GREATEST(COALESCE((x->>'quantidade')::numeric, 1), 0.001),
      COALESCE(NULLIF(x->>'unidade', ''), 'UN'),
      GREATEST(COALESCE((x->>'valor_unitario')::numeric, 0), 0),
      (ord - 1)::int
    FROM jsonb_array_elements(_o.itens) WITH ORDINALITY AS t(x, ord);
  END IF;
  _oc := 'OC-' || _num;
  UPDATE public.manut_os SET oc_numero = _oc, oc_emitida_em = now(), oc_desconto = _o.valor_desconto, oc_frete = _o.valor_frete WHERE id = _o.os_id;
  RETURN _oc;
END $$;
REVOKE EXECUTE ON FUNCTION public.manut_os_escolher_orcamento(uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manut_os_escolher_orcamento(uuid, text, boolean) TO authenticated;
