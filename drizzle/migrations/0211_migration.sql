CREATE TABLE public.epi_solicitacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  colaborador_id uuid NOT NULL REFERENCES public.sgg_colaboradores(id),
  filial_id uuid REFERENCES public.filiais(id),
  motivo text NOT NULL CHECK (motivo IN ('primeira','troca_prazo','desgaste','dano','perda','tamanho','outro')),
  justificativa text NOT NULL DEFAULT '',
  itens jsonb NOT NULL CHECK (jsonb_typeof(itens) = 'array' AND jsonb_array_length(itens) > 0),
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aprovada','recusada','cancelada')),
  decidido_por uuid, decidido_em timestamptz, decisao_motivo text,
  entregas uuid[] NOT NULL DEFAULT '{}',
  criado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.epi_solicitacoes TO authenticated;
GRANT ALL ON public.epi_solicitacoes TO service_role;
ALTER TABLE public.epi_solicitacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY epi_solic_ler ON public.epi_solicitacoes FOR SELECT TO authenticated USING (public.epi_colab_ok(colaborador_id));
CREATE POLICY epi_solic_criar ON public.epi_solicitacoes FOR INSERT TO authenticated WITH CHECK (public.epi_colab_ok(colaborador_id) AND status = 'pendente');
CREATE POLICY epi_solic_cancelar ON public.epi_solicitacoes FOR UPDATE TO authenticated USING (public.epi_colab_ok(colaborador_id)) WITH CHECK (public.epi_colab_ok(colaborador_id));
CREATE INDEX epi_solic_status_idx ON public.epi_solicitacoes(status, created_at DESC);

-- Prepara/trava: filial do colaborador; decisão só pela RPC; app só cancela pendente.
CREATE OR REPLACE FUNCTION public.tg_epi_solicitacoes() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT filial_id INTO NEW.filial_id FROM public.sgg_colaboradores WHERE id = NEW.colaborador_id;
    NEW.criado_por := auth.uid(); NEW.status := 'pendente'; NEW.entregas := '{}'; NEW.decidido_por := NULL; NEW.decidido_em := NULL;
    IF NEW.motivo <> 'primeira' AND length(trim(NEW.justificativa)) < 5 THEN RAISE EXCEPTION 'Informe a justificativa do pedido.'; END IF;
    RETURN NEW;
  END IF;
  IF current_setting('epi.decisao', true) = 'on' THEN RETURN NEW; END IF;
  IF OLD.status = 'pendente' AND NEW.status = 'cancelada' AND NEW.itens = OLD.itens AND NEW.colaborador_id = OLD.colaborador_id THEN
    NEW.decidido_por := auth.uid(); NEW.decidido_em := now(); RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Pedido só pode ser cancelado enquanto pendente; aprovação e recusa pelo botão Decidir.';
END $$;
CREATE TRIGGER epi_solicitacoes_trg BEFORE INSERT OR UPDATE ON public.epi_solicitacoes FOR EACH ROW EXECUTE FUNCTION public.tg_epi_solicitacoes();

-- Aprovar cria as entregas (sem assinatura, baixa estoque pelo trigger existente); recusar exige motivo.
CREATE OR REPLACE FUNCTION public.epi_decidir_solicitacao(_id uuid, _aprovar boolean, _motivo text DEFAULT NULL)
RETURNS uuid[] LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _s public.epi_solicitacoes; _it jsonb; _ids uuid[] := '{}'; _novo uuid;
BEGIN
  SELECT * INTO _s FROM public.epi_solicitacoes WHERE id = _id FOR UPDATE;
  IF _s.id IS NULL OR NOT public.epi_colab_ok(_s.colaborador_id) THEN RAISE EXCEPTION 'Pedido não encontrado.'; END IF;
  IF _s.status <> 'pendente' THEN RAISE EXCEPTION 'Pedido já decidido.'; END IF;
  IF NOT _aprovar AND length(trim(coalesce(_motivo,''))) < 5 THEN RAISE EXCEPTION 'Informe o motivo da recusa.'; END IF;
  IF _aprovar THEN
    FOR _it IN SELECT * FROM jsonb_array_elements(_s.itens) LOOP
      INSERT INTO public.epi_entregas (colaborador_id, item_id, quantidade, tamanho, entregue_em, motivo, observacoes, origem)
      VALUES (_s.colaborador_id, (_it->>'item_id')::uuid, greatest(1, least(50, coalesce((_it->>'quantidade')::int, 1))), coalesce(_it->>'tamanho',''), current_date, _s.motivo,
              'Pedido de EPI' || CASE WHEN _s.justificativa <> '' THEN ': ' || _s.justificativa ELSE '' END, 'sistema')
      RETURNING id INTO _novo;
      _ids := _ids || _novo;
    END LOOP;
  END IF;
  PERFORM set_config('epi.decisao', 'on', true);
  UPDATE public.epi_solicitacoes SET status = CASE WHEN _aprovar THEN 'aprovada' ELSE 'recusada' END, decidido_por = auth.uid(), decidido_em = now(), decisao_motivo = nullif(trim(coalesce(_motivo,'')),''), entregas = _ids WHERE id = _id;
  PERFORM set_config('epi.decisao', 'off', true);
  RETURN _ids;
END $$;
REVOKE EXECUTE ON FUNCTION public.epi_decidir_solicitacao(uuid, boolean, text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.epi_decidir_solicitacao(uuid, boolean, text) TO authenticated;

-- Devolução: data + motivo; item reutilizável volta ao estoque (movimento 'devolucao').
ALTER TABLE public.epi_estoque_movimentos DROP CONSTRAINT IF EXISTS epi_estoque_movimentos_tipo_check;
ALTER TABLE public.epi_estoque_movimentos ADD CONSTRAINT epi_estoque_movimentos_tipo_check CHECK (tipo IN ('entrada','ajuste','entrega','estorno','devolucao'));

CREATE OR REPLACE FUNCTION public.epi_registrar_devolucao(_entrega uuid, _data date, _motivo text, _reutilizavel boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _e public.epi_entregas;
BEGIN
  SELECT * INTO _e FROM public.epi_entregas WHERE id = _entrega FOR UPDATE;
  IF _e.id IS NULL OR NOT public.epi_colab_ok(_e.colaborador_id) THEN RAISE EXCEPTION 'Entrega não encontrada.'; END IF;
  IF _e.anulada_em IS NOT NULL THEN RAISE EXCEPTION 'Entrega anulada.'; END IF;
  IF _e.devolvido_em IS NOT NULL THEN RAISE EXCEPTION 'Devolução já registrada.'; END IF;
  IF _data IS NULL OR _data > current_date THEN RAISE EXCEPTION 'Data da devolução inválida.'; END IF;
  IF length(trim(coalesce(_motivo,''))) < 3 THEN RAISE EXCEPTION 'Informe o motivo da devolução.'; END IF;
  UPDATE public.epi_entregas SET devolvido_em = _data, devolucao_motivo = trim(_motivo) || CASE WHEN _reutilizavel THEN ' · voltou ao estoque' ELSE ' · descartado' END WHERE id = _entrega;
  IF _reutilizavel AND _e.origem = 'sistema' THEN
    INSERT INTO public.epi_estoque_movimentos (filial_id, item_id, tamanho, tipo, quantidade, entrega_id, motivo, criado_por)
    VALUES (_e.filial_id, _e.item_id, _e.tamanho, 'devolucao', _e.quantidade, _e.id, 'Devolução reutilizável: ' || trim(_motivo), auth.uid());
  END IF;
  INSERT INTO public.epi_auditoria (colaborador_id, ficha_importada_id, entrega_id, acao, detalhe, usuario)
  VALUES (_e.colaborador_id, _e.ficha_importada_id, _e.id, 'devolucao', _e.item_nome || ' · devolvido ' || to_char(_data,'DD/MM/YYYY') || CASE WHEN _reutilizavel THEN ' · voltou ao estoque' ELSE ' · descartado' END, auth.uid());
END $$;
REVOKE EXECUTE ON FUNCTION public.epi_registrar_devolucao(uuid, date, text, boolean) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.epi_registrar_devolucao(uuid, date, text, boolean) TO authenticated;