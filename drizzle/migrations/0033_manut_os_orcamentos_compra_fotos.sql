ALTER TABLE public.manut_os
  ADD COLUMN IF NOT EXISTS oc_numero text,
  ADD COLUMN IF NOT EXISTS oc_emitida_em timestamptz,
  ADD COLUMN IF NOT EXISTS orcamento_justificativa text;

CREATE TABLE public.manut_os_orcamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  os_id uuid NOT NULL REFERENCES public.manut_os(id) ON DELETE CASCADE,
  fornecedor text NOT NULL,
  cnpj text,
  telefone text,
  numero text,
  data_orcamento date,
  validade date,
  prazo_dias integer,
  condicao_pagamento text,
  valor_pecas numeric(14,2) NOT NULL DEFAULT 0,
  valor_servicos numeric(14,2) NOT NULL DEFAULT 0,
  valor_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (valor_total >= 0),
  itens jsonb NOT NULL DEFAULT '[]'::jsonb,
  arquivo_path text,
  arquivo_nome text,
  escolhido boolean NOT NULL DEFAULT false,
  observacao text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX manut_os_orcamentos_os_idx ON public.manut_os_orcamentos(os_id);
CREATE UNIQUE INDEX manut_os_orcamentos_um_escolhido ON public.manut_os_orcamentos(os_id) WHERE escolhido;

CREATE TABLE public.manut_os_compra_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  os_id uuid NOT NULL REFERENCES public.manut_os(id) ON DELETE CASCADE,
  orcamento_id uuid REFERENCES public.manut_os_orcamentos(id) ON DELETE SET NULL,
  tipo text NOT NULL CHECK (tipo IN ('peca','servico')),
  codigo text,
  descricao text NOT NULL,
  quantidade numeric(12,3) NOT NULL DEFAULT 1 CHECK (quantidade > 0),
  unidade text NOT NULL DEFAULT 'UN',
  valor_unitario numeric(14,2) NOT NULL DEFAULT 0 CHECK (valor_unitario >= 0),
  ordem integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX manut_os_compra_itens_os_idx ON public.manut_os_compra_itens(os_id, ordem);

CREATE TABLE public.manut_os_fotos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  os_id uuid NOT NULL REFERENCES public.manut_os(id) ON DELETE CASCADE,
  compra_item_id uuid REFERENCES public.manut_os_compra_itens(id) ON DELETE SET NULL,
  momento text NOT NULL CHECK (momento IN ('antes','depois')),
  arquivo_path text NOT NULL,
  legenda text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX manut_os_fotos_os_idx ON public.manut_os_fotos(os_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.manut_os_orcamentos TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.manut_os_compra_itens TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.manut_os_fotos TO authenticated;
GRANT ALL ON public.manut_os_orcamentos TO service_role;
GRANT ALL ON public.manut_os_compra_itens TO service_role;
GRANT ALL ON public.manut_os_fotos TO service_role;

ALTER TABLE public.manut_os_orcamentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manut_os_compra_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manut_os_fotos ENABLE ROW LEVEL SECURITY;

-- Mesma regra de acesso da O.S. (a O.S. já segue a filial do veículo).
CREATE POLICY manut_os_orcamentos_acesso ON public.manut_os_orcamentos FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = manut_os_orcamentos.os_id))
  WITH CHECK (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = manut_os_orcamentos.os_id));
CREATE POLICY manut_os_compra_itens_acesso ON public.manut_os_compra_itens FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = manut_os_compra_itens.os_id))
  WITH CHECK (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = manut_os_compra_itens.os_id));
CREATE POLICY manut_os_fotos_acesso ON public.manut_os_fotos FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = manut_os_fotos.os_id))
  WITH CHECK (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = manut_os_fotos.os_id));

-- O.S. concluída ou cancelada: orçamentos, ordem de compra e fotos ficam travados (evidência da O.S.).
CREATE OR REPLACE FUNCTION public.tg_manut_os_anexos_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _st text;
BEGIN
  SELECT status INTO _st FROM public.manut_os WHERE id = COALESCE(NEW.os_id, OLD.os_id);
  IF _st IN ('concluida','cancelada') THEN
    RAISE EXCEPTION 'A O.S. já está % — orçamentos, ordem de compra e fotos não podem mais ser alterados.', CASE WHEN _st = 'concluida' THEN 'concluída' ELSE 'cancelada' END;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE TRIGGER manut_os_orcamentos_guard BEFORE INSERT OR UPDATE OR DELETE ON public.manut_os_orcamentos
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_anexos_guard();
CREATE TRIGGER manut_os_compra_itens_guard BEFORE INSERT OR UPDATE OR DELETE ON public.manut_os_compra_itens
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_anexos_guard();
CREATE TRIGGER manut_os_fotos_guard BEFORE INSERT OR UPDATE OR DELETE ON public.manut_os_fotos
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_anexos_guard();

-- Escolher o orçamento vencedor: exige 3 ou mais orçamentos; se não for o menor valor, exige justificativa na O.S.
CREATE OR REPLACE FUNCTION public.tg_manut_os_orcamento_escolha()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _qtd int; _menor numeric; _just text;
BEGIN
  IF NEW.escolhido AND NOT COALESCE(OLD.escolhido, false) THEN
    SELECT count(*), min(valor_total) INTO _qtd, _menor FROM public.manut_os_orcamentos WHERE os_id = NEW.os_id;
    IF _qtd < 3 THEN
      RAISE EXCEPTION 'Anexe pelo menos 3 orçamentos antes de escolher o fornecedor (há %).', _qtd;
    END IF;
    IF NEW.valor_total > _menor THEN
      SELECT orcamento_justificativa INTO _just FROM public.manut_os WHERE id = NEW.os_id;
      IF COALESCE(btrim(_just), '') = '' THEN
        RAISE EXCEPTION 'Este orçamento não é o de menor valor: informe a justificativa da escolha.';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER manut_os_orcamento_escolha BEFORE INSERT OR UPDATE ON public.manut_os_orcamentos
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_orcamento_escolha();

-- Monta a ordem de compra a partir do orçamento escolhido (roda com as permissões de quem chama).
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
  UPDATE public.manut_os SET oc_numero = _oc, oc_emitida_em = now() WHERE id = _o.os_id;
  RETURN _oc;
END $$;
REVOKE EXECUTE ON FUNCTION public.manut_os_escolher_orcamento(uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manut_os_escolher_orcamento(uuid, text, boolean) TO authenticated;

-- Arquivos (orçamentos e fotos) na pasta da O.S.: só quem enxerga a O.S. lê/envia; só quem enviou exclui.
CREATE POLICY manut_os_anexos_ler ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'manut-os-anexos' AND EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id::text = (storage.foldername(storage.objects.name))[1]));
CREATE POLICY manut_os_anexos_enviar ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'manut-os-anexos' AND EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id::text = (storage.foldername(storage.objects.name))[1] AND o.status NOT IN ('concluida','cancelada')));
CREATE POLICY manut_os_anexos_excluir ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'manut-os-anexos' AND owner_id = (SELECT auth.uid()::text)
    AND EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id::text = (storage.foldername(storage.objects.name))[1] AND o.status NOT IN ('concluida','cancelada')));