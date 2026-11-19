CREATE TABLE public.epi_prazo_historico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  criado_em timestamptz NOT NULL DEFAULT now(),
  usuario_id uuid DEFAULT auth.uid(),
  usuario_nome text,
  origem text NOT NULL,
  item_id uuid,
  item_nome text,
  troca_dias_antes integer,
  troca_dias_depois integer,
  qtd_entregas integer NOT NULL DEFAULT 0,
  detalhes jsonb NOT NULL DEFAULT '[]'::jsonb
);
GRANT SELECT ON public.epi_prazo_historico TO authenticated;
GRANT ALL ON public.epi_prazo_historico TO service_role;
ALTER TABLE public.epi_prazo_historico ENABLE ROW LEVEL SECURITY;
CREATE POLICY epi_prazo_hist_ler ON public.epi_prazo_historico FOR SELECT TO authenticated USING ((SELECT public.sgg_pode(auth.uid())));
CREATE INDEX epi_prazo_hist_data ON public.epi_prazo_historico (criado_em DESC);

ALTER TABLE public.epi_itens ADD COLUMN custo_unitario numeric(12,2);
ALTER TABLE public.epi_entregas ADD COLUMN custo_unitario numeric(12,2);

CREATE OR REPLACE FUNCTION public.tg_epi_entregas_custo()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.custo_unitario IS NULL THEN
    SELECT custo_unitario INTO NEW.custo_unitario FROM public.epi_itens WHERE id = NEW.item_id;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_epi_entregas_custo() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER epi_entregas_custo BEFORE INSERT ON public.epi_entregas
  FOR EACH ROW EXECUTE FUNCTION public.tg_epi_entregas_custo();

CREATE OR REPLACE FUNCTION public.epi_nome_usuario()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(nullif(full_name,''), email) FROM public.profiles WHERE id = auth.uid()
$$;
REVOKE ALL ON FUNCTION public.epi_nome_usuario() FROM PUBLIC, anon, authenticated;

-- Recalcula as entregas de um item e grava o histórico (uso interno)
CREATE OR REPLACE FUNCTION public.epi_recalcular_item(_item_id uuid, _origem text, _antes integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _i public.epi_itens; _det jsonb; n integer;
BEGIN
  SELECT * INTO _i FROM public.epi_itens WHERE id = _item_id;
  WITH alvo AS (
    SELECT e.id, e.colaborador_id, e.entregue_em, e.troca_prevista AS antes,
           CASE WHEN _i.troca_dias IS NULL THEN NULL ELSE e.entregue_em + _i.troca_dias END AS depois
      FROM public.epi_entregas e
     WHERE e.item_id = _item_id AND e.anulada_em IS NULL
  ), mud AS (
    UPDATE public.epi_entregas e SET troca_prevista = a.depois
      FROM alvo a WHERE e.id = a.id AND a.antes IS DISTINCT FROM a.depois
    RETURNING a.id, a.colaborador_id, a.entregue_em, a.antes, a.depois
  )
  SELECT count(*), coalesce(jsonb_agg(jsonb_build_object(
           'entrega_id', m.id, 'colaborador', c.nome, 'entregue_em', m.entregue_em,
           'antes', m.antes, 'depois', m.depois) ORDER BY c.nome), '[]'::jsonb)
    INTO n, _det
    FROM mud m LEFT JOIN public.sgg_colaboradores c ON c.id = m.colaborador_id;
  IF n > 0 OR _origem = 'item_alterado' THEN
    INSERT INTO public.epi_prazo_historico (usuario_id, usuario_nome, origem, item_id, item_nome, troca_dias_antes, troca_dias_depois, qtd_entregas, detalhes)
    VALUES (auth.uid(), public.epi_nome_usuario(), _origem, _i.id, _i.nome, _antes, _i.troca_dias, n, _det);
  END IF;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.epi_recalcular_item(uuid, text, integer) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tg_epi_itens_recalcular_trocas()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.troca_dias IS DISTINCT FROM OLD.troca_dias THEN
    PERFORM public.epi_recalcular_item(NEW.id, 'item_alterado', OLD.troca_dias);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_epi_itens_recalcular_trocas() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.epi_recalcular_trocas()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; n integer := 0;
BEGIN
  IF NOT public.sgg_pode(auth.uid()) THEN RAISE EXCEPTION 'Sem permissão.'; END IF;
  FOR r IN SELECT id, troca_dias FROM public.epi_itens LOOP
    n := n + public.epi_recalcular_item(r.id, 'botao', r.troca_dias);
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.epi_recalcular_trocas() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.epi_recalcular_trocas() TO authenticated;