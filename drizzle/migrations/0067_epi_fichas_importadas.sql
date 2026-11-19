CREATE TABLE public.epi_fichas_importadas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  colaborador_id uuid NOT NULL REFERENCES public.sgg_colaboradores(id) ON DELETE CASCADE,
  arquivo_path text NOT NULL,
  arquivo_nome text NOT NULL,
  arquivo_sha256 text NOT NULL CHECK (arquivo_sha256 ~ '^[0-9a-f]{64}$'),
  data_ficha date,
  nome_documento text,
  cpf_documento text,
  empresa_documento text,
  leitura jsonb NOT NULL DEFAULT '{}'::jsonb,
  itens_importados integer NOT NULL DEFAULT 0,
  observacoes text,
  criado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT epi_fichas_importadas_arquivo_unico UNIQUE (colaborador_id, arquivo_sha256)
);
CREATE INDEX epi_fichas_importadas_colab_idx ON public.epi_fichas_importadas (colaborador_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.epi_fichas_importadas TO authenticated;
GRANT ALL ON public.epi_fichas_importadas TO service_role;
ALTER TABLE public.epi_fichas_importadas ENABLE ROW LEVEL SECURITY;

CREATE POLICY epi_fichas_importadas_ler ON public.epi_fichas_importadas FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.sgg_colaboradores c WHERE c.id = epi_fichas_importadas.colaborador_id));
CREATE POLICY epi_fichas_importadas_criar ON public.epi_fichas_importadas FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.sgg_colaboradores c WHERE c.id = epi_fichas_importadas.colaborador_id));
CREATE POLICY epi_fichas_importadas_atualizar ON public.epi_fichas_importadas FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.sgg_colaboradores c WHERE c.id = epi_fichas_importadas.colaborador_id))
  WITH CHECK (EXISTS (SELECT 1 FROM public.sgg_colaboradores c WHERE c.id = epi_fichas_importadas.colaborador_id));
CREATE POLICY epi_fichas_importadas_apagar ON public.epi_fichas_importadas FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.sgg_colaboradores c WHERE c.id = epi_fichas_importadas.colaborador_id));

-- Só a contagem e observações mudam depois de gravada; arquivo e leitura ficam como evidência.
CREATE OR REPLACE FUNCTION public.tg_epi_fichas_importadas_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.colaborador_id IS DISTINCT FROM OLD.colaborador_id OR NEW.arquivo_path IS DISTINCT FROM OLD.arquivo_path
     OR NEW.arquivo_sha256 IS DISTINCT FROM OLD.arquivo_sha256 OR NEW.leitura IS DISTINCT FROM OLD.leitura
     OR NEW.criado_por IS DISTINCT FROM OLD.criado_por OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'A ficha anexada não pode ser alterada: desfaça a importação e anexe de novo.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER epi_fichas_importadas_guard BEFORE UPDATE ON public.epi_fichas_importadas
  FOR EACH ROW EXECUTE FUNCTION public.tg_epi_fichas_importadas_guard();

ALTER TABLE public.epi_entregas
  ADD COLUMN origem text NOT NULL DEFAULT 'sistema',
  ADD COLUMN ficha_importada_id uuid REFERENCES public.epi_fichas_importadas(id) ON DELETE CASCADE;
ALTER TABLE public.epi_entregas ADD CONSTRAINT epi_entregas_origem_check
  CHECK ((origem = 'sistema' AND ficha_importada_id IS NULL) OR (origem = 'ficha_papel' AND ficha_importada_id IS NOT NULL));
CREATE INDEX epi_entregas_ficha_idx ON public.epi_entregas (ficha_importada_id) WHERE ficha_importada_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.tg_epi_entregas_preparar()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE _i public.epi_itens; _assinada boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.origem IS DISTINCT FROM OLD.origem OR NEW.ficha_importada_id IS DISTINCT FROM OLD.ficha_importada_id THEN
      RAISE EXCEPTION 'A origem da entrega não pode ser alterada.';
    END IF;
    SELECT OLD.origem = 'ficha_papel' OR EXISTS (SELECT 1 FROM public.epi_assinaturas a WHERE OLD.id = ANY(a.entregas) AND a.assinado_em IS NOT NULL AND a.revogado_em IS NULL) INTO _assinada;
    IF _assinada AND (NEW.item_id IS DISTINCT FROM OLD.item_id OR NEW.colaborador_id IS DISTINCT FROM OLD.colaborador_id
       OR NEW.quantidade IS DISTINCT FROM OLD.quantidade OR NEW.tamanho IS DISTINCT FROM OLD.tamanho
       OR NEW.entregue_em IS DISTINCT FROM OLD.entregue_em OR NEW.motivo IS DISTINCT FROM OLD.motivo OR NEW.ca_numero IS DISTINCT FROM OLD.ca_numero) THEN
      RAISE EXCEPTION 'Entrega já assinada pelo colaborador: só é possível registrar a devolução.';
    END IF;
    IF NEW.colaborador_id IS DISTINCT FROM OLD.colaborador_id OR NEW.item_id IS DISTINCT FROM OLD.item_id OR NEW.quantidade IS DISTINCT FROM OLD.quantidade OR NEW.tamanho IS DISTINCT FROM OLD.tamanho THEN
      RAISE EXCEPTION 'Para trocar item, quantidade ou tamanho, apague a entrega e lance de novo.';
    END IF;
    NEW.filial_id := OLD.filial_id;
    NEW.criado_por := OLD.criado_por;
    NEW.created_at := OLD.created_at;
  END IF;
  SELECT * INTO _i FROM public.epi_itens WHERE id = NEW.item_id;
  IF _i.id IS NULL THEN RAISE EXCEPTION 'Item não encontrado.'; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NOT _i.ativo THEN RAISE EXCEPTION 'Item % está desativado.', _i.nome; END IF;
    IF NEW.origem = 'ficha_papel' AND NOT EXISTS (SELECT 1 FROM public.epi_fichas_importadas f WHERE f.id = NEW.ficha_importada_id AND f.colaborador_id = NEW.colaborador_id) THEN
      RAISE EXCEPTION 'A ficha anexada é de outro colaborador.';
    END IF;
    SELECT filial_id INTO NEW.filial_id FROM public.sgg_colaboradores WHERE id = NEW.colaborador_id;
    IF NEW.filial_id IS NULL THEN RAISE EXCEPTION 'Colaborador sem filial: informe a filial no cadastro antes da entrega.'; END IF;
    NEW.categoria := _i.categoria;
    NEW.item_nome := _i.nome;
    IF NEW.ca_numero IS NULL OR trim(NEW.ca_numero) = '' THEN NEW.ca_numero := _i.ca_numero; END IF;
    NEW.tamanho := coalesce(trim(NEW.tamanho), '');
    NEW.criado_por := auth.uid();
  END IF;
  NEW.troca_prevista := CASE WHEN _i.troca_dias IS NULL THEN NULL ELSE NEW.entregue_em + _i.troca_dias END;
  IF NEW.devolvido_em IS NOT NULL AND NEW.devolvido_em < NEW.entregue_em THEN RAISE EXCEPTION 'A devolução não pode ser antes da entrega.'; END IF;
  RETURN NEW;
END $function$;

-- Entrega de ficha em papel já aconteceu antes do sistema: não baixa nem estorna estoque.
CREATE OR REPLACE FUNCTION public.tg_epi_entregas_estoque()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.origem = 'ficha_papel' THEN RETURN NEW; END IF;
    INSERT INTO public.epi_estoque_movimentos (filial_id, item_id, tamanho, tipo, quantidade, entrega_id, motivo, criado_por)
    VALUES (NEW.filial_id, NEW.item_id, NEW.tamanho, 'entrega', -NEW.quantidade, NEW.id, 'Entrega ao colaborador', auth.uid());
    RETURN NEW;
  END IF;
  IF OLD.origem = 'ficha_papel' THEN RETURN OLD; END IF;
  IF EXISTS (SELECT 1 FROM public.epi_assinaturas a WHERE OLD.id = ANY(a.entregas) AND a.assinado_em IS NOT NULL AND a.revogado_em IS NULL) THEN
    RAISE EXCEPTION 'Entrega já assinada pelo colaborador não pode ser apagada.';
  END IF;
  INSERT INTO public.epi_estoque_movimentos (filial_id, item_id, tamanho, tipo, quantidade, entrega_id, motivo, criado_por)
  VALUES (OLD.filial_id, OLD.item_id, OLD.tamanho, 'estorno', OLD.quantidade, OLD.id, 'Entrega apagada', auth.uid());
  RETURN OLD;
END $function$;

-- O link de assinatura cobre só entregas lançadas no sistema (as da ficha em papel já foram assinadas no papel).
CREATE OR REPLACE FUNCTION public.epi_link_assinatura(_colaborador_id uuid, _contato text DEFAULT NULL::text, _dias integer DEFAULT 7)
 RETURNS epi_assinaturas
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE _r public.epi_assinaturas; _c record; _ids uuid[];
BEGIN
  SELECT id, nome INTO _c FROM public.sgg_colaboradores WHERE id = _colaborador_id;
  IF _c.id IS NULL THEN RAISE EXCEPTION 'Colaborador não encontrado ou sem acesso.'; END IF;
  SELECT array_agg(e.id ORDER BY e.entregue_em, e.created_at) INTO _ids FROM public.epi_entregas e
   WHERE e.colaborador_id = _colaborador_id AND e.origem = 'sistema'
     AND NOT EXISTS (SELECT 1 FROM public.epi_assinaturas a WHERE e.id = ANY(a.entregas) AND a.assinado_em IS NOT NULL AND a.revogado_em IS NULL);
  IF _ids IS NULL THEN RAISE EXCEPTION 'Não há entregas aguardando assinatura para este colaborador.'; END IF;
  UPDATE public.epi_assinaturas SET revogado_em = now()
   WHERE colaborador_id = _colaborador_id AND revogado_em IS NULL AND assinado_em IS NULL;
  IF nullif(trim(coalesce(_contato,'')), '') IS NOT NULL THEN
    UPDATE public.sgg_colaboradores SET telefone = trim(_contato) WHERE id = _colaborador_id AND telefone IS DISTINCT FROM trim(_contato);
  END IF;
  INSERT INTO public.epi_assinaturas (colaborador_id, entregas, nome, contato, token, expira_em)
  VALUES (_colaborador_id, _ids, _c.nome, nullif(trim(coalesce(_contato,'')), ''),
    replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
    now() + make_interval(days => greatest(1, least(coalesce(_dias, 7), 30))))
  RETURNING * INTO _r;
  RETURN _r;
END $function$;