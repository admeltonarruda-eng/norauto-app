ALTER TABLE public.sgg_colaboradores ADD COLUMN IF NOT EXISTS telefone text;

-- Catálogo de EPIs e uniformes
CREATE TABLE public.epi_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  categoria text NOT NULL CHECK (categoria IN ('epi','uniforme')),
  nome text NOT NULL CHECK (length(trim(nome)) >= 2),
  ca_numero text,
  ca_validade date,
  fabricante text,
  troca_dias integer CHECK (troca_dias IS NULL OR troca_dias BETWEEN 1 AND 3650),
  qtd_padrao integer NOT NULL DEFAULT 1 CHECK (qtd_padrao BETWEEN 1 AND 50),
  tamanho_tipo text NOT NULL DEFAULT 'unico' CHECK (tamanho_tipo IN ('camisa','calca','calcado','luva','unico')),
  estoque_minimo integer NOT NULL DEFAULT 0 CHECK (estoque_minimo >= 0),
  ativo boolean NOT NULL DEFAULT true,
  observacoes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX epi_itens_nome_unico ON public.epi_itens (categoria, lower(trim(nome)));
GRANT SELECT, INSERT, UPDATE ON public.epi_itens TO authenticated;
GRANT ALL ON public.epi_itens TO service_role;
ALTER TABLE public.epi_itens ENABLE ROW LEVEL SECURITY;
CREATE POLICY epi_itens_ler ON public.epi_itens FOR SELECT TO authenticated USING ((SELECT public.sgg_pode(auth.uid())));
CREATE POLICY epi_itens_criar ON public.epi_itens FOR INSERT TO authenticated WITH CHECK ((SELECT public.sgg_pode(auth.uid())));
CREATE POLICY epi_itens_editar ON public.epi_itens FOR UPDATE TO authenticated USING ((SELECT public.sgg_pode(auth.uid()))) WITH CHECK ((SELECT public.sgg_pode(auth.uid())));

-- Tamanhos por colaborador
CREATE TABLE public.epi_tamanhos (
  colaborador_id uuid PRIMARY KEY REFERENCES public.sgg_colaboradores(id) ON DELETE CASCADE,
  camisa text, calca text, calcado text, luva text,
  observacoes text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid DEFAULT auth.uid()
);
GRANT SELECT, INSERT, UPDATE ON public.epi_tamanhos TO authenticated;
GRANT ALL ON public.epi_tamanhos TO service_role;
ALTER TABLE public.epi_tamanhos ENABLE ROW LEVEL SECURITY;
CREATE POLICY epi_tamanhos_colab ON public.epi_tamanhos FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.sgg_colaboradores c WHERE c.id = epi_tamanhos.colaborador_id))
  WITH CHECK (EXISTS (SELECT 1 FROM public.sgg_colaboradores c WHERE c.id = epi_tamanhos.colaborador_id));

-- Entregas (linhas da ficha)
CREATE TABLE public.epi_entregas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  colaborador_id uuid NOT NULL REFERENCES public.sgg_colaboradores(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.epi_itens(id),
  filial_id uuid REFERENCES public.filiais(id),
  categoria text NOT NULL DEFAULT 'epi' CHECK (categoria IN ('epi','uniforme')),
  item_nome text NOT NULL DEFAULT '',
  ca_numero text,
  quantidade integer NOT NULL DEFAULT 1 CHECK (quantidade BETWEEN 1 AND 50),
  tamanho text NOT NULL DEFAULT '',
  entregue_em date NOT NULL DEFAULT current_date,
  motivo text NOT NULL DEFAULT 'primeira' CHECK (motivo IN ('primeira','troca_prazo','desgaste','dano','perda','tamanho','outro')),
  troca_prevista date,
  devolvido_em date,
  devolucao_motivo text,
  observacoes text,
  criado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX epi_entregas_colab_idx ON public.epi_entregas (colaborador_id, entregue_em DESC);
CREATE INDEX epi_entregas_item_idx ON public.epi_entregas (item_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.epi_entregas TO authenticated;
GRANT ALL ON public.epi_entregas TO service_role;
ALTER TABLE public.epi_entregas ENABLE ROW LEVEL SECURITY;
CREATE POLICY epi_entregas_colab ON public.epi_entregas FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.sgg_colaboradores c WHERE c.id = epi_entregas.colaborador_id))
  WITH CHECK (EXISTS (SELECT 1 FROM public.sgg_colaboradores c WHERE c.id = epi_entregas.colaborador_id));

-- Pedidos de assinatura por link
CREATE TABLE public.epi_assinaturas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  colaborador_id uuid NOT NULL REFERENCES public.sgg_colaboradores(id) ON DELETE CASCADE,
  entregas uuid[] NOT NULL CHECK (cardinality(entregas) > 0),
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
CREATE INDEX epi_assinaturas_colab_idx ON public.epi_assinaturas (colaborador_id);
CREATE INDEX epi_assinaturas_entregas_idx ON public.epi_assinaturas USING gin (entregas);
GRANT SELECT, INSERT, UPDATE ON public.epi_assinaturas TO authenticated;
GRANT ALL ON public.epi_assinaturas TO service_role;
ALTER TABLE public.epi_assinaturas ENABLE ROW LEVEL SECURITY;
CREATE POLICY epi_assinaturas_ler ON public.epi_assinaturas FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.sgg_colaboradores c WHERE c.id = epi_assinaturas.colaborador_id));
CREATE POLICY epi_assinaturas_criar ON public.epi_assinaturas FOR INSERT TO authenticated
  WITH CHECK (assinado_em IS NULL AND assinatura_png IS NULL AND revogado_em IS NULL
    AND EXISTS (SELECT 1 FROM public.sgg_colaboradores c WHERE c.id = epi_assinaturas.colaborador_id));
CREATE POLICY epi_assinaturas_revogar ON public.epi_assinaturas FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.sgg_colaboradores c WHERE c.id = epi_assinaturas.colaborador_id))
  WITH CHECK (EXISTS (SELECT 1 FROM public.sgg_colaboradores c WHERE c.id = epi_assinaturas.colaborador_id));

-- Movimentos de estoque por filial (append-only); saldo = soma dos movimentos
CREATE TABLE public.epi_estoque_movimentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  filial_id uuid NOT NULL REFERENCES public.filiais(id),
  item_id uuid NOT NULL REFERENCES public.epi_itens(id),
  tamanho text NOT NULL DEFAULT '',
  tipo text NOT NULL CHECK (tipo IN ('entrada','ajuste','entrega','estorno')),
  quantidade integer NOT NULL CHECK (quantidade <> 0),
  entrega_id uuid,
  documento text,
  motivo text,
  criado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX epi_estoque_mov_idx ON public.epi_estoque_movimentos (filial_id, item_id, tamanho);
GRANT SELECT, INSERT ON public.epi_estoque_movimentos TO authenticated;
GRANT ALL ON public.epi_estoque_movimentos TO service_role;
ALTER TABLE public.epi_estoque_movimentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY epi_estoque_ler ON public.epi_estoque_movimentos FOR SELECT TO authenticated
  USING ((SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR filial_id IN (SELECT public.filiais_efetivas(auth.uid()))));
CREATE POLICY epi_estoque_lancar ON public.epi_estoque_movimentos FOR INSERT TO authenticated
  WITH CHECK (tipo IN ('entrada','ajuste') AND entrega_id IS NULL
    AND (tipo <> 'entrada' OR quantidade > 0)
    AND (SELECT public.sgg_pode(auth.uid())) AND ((SELECT public.ve_tudo(auth.uid())) OR filial_id IN (SELECT public.filiais_permitidas(auth.uid()))));

-- Entrega: preenche item/CA/filial/troca prevista; trava entregas assinadas
CREATE OR REPLACE FUNCTION public.tg_epi_entregas_preparar()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _i public.epi_itens; _assinada boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    SELECT EXISTS (SELECT 1 FROM public.epi_assinaturas a WHERE OLD.id = ANY(a.entregas) AND a.assinado_em IS NOT NULL AND a.revogado_em IS NULL) INTO _assinada;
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
END $$;
CREATE TRIGGER epi_entregas_preparar BEFORE INSERT OR UPDATE ON public.epi_entregas
  FOR EACH ROW EXECUTE FUNCTION public.tg_epi_entregas_preparar();

-- Baixa no estoque na entrega, estorno ao apagar entrega não assinada
CREATE OR REPLACE FUNCTION public.tg_epi_entregas_estoque()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.epi_estoque_movimentos (filial_id, item_id, tamanho, tipo, quantidade, entrega_id, motivo, criado_por)
    VALUES (NEW.filial_id, NEW.item_id, NEW.tamanho, 'entrega', -NEW.quantidade, NEW.id, 'Entrega ao colaborador', auth.uid());
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM public.epi_assinaturas a WHERE OLD.id = ANY(a.entregas) AND a.assinado_em IS NOT NULL AND a.revogado_em IS NULL) THEN
    RAISE EXCEPTION 'Entrega já assinada pelo colaborador não pode ser apagada.';
  END IF;
  INSERT INTO public.epi_estoque_movimentos (filial_id, item_id, tamanho, tipo, quantidade, entrega_id, motivo, criado_por)
  VALUES (OLD.filial_id, OLD.item_id, OLD.tamanho, 'estorno', OLD.quantidade, OLD.id, 'Entrega apagada', auth.uid());
  RETURN OLD;
END $$;
REVOKE EXECUTE ON FUNCTION public.tg_epi_entregas_estoque() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER epi_entregas_estoque_ins AFTER INSERT ON public.epi_entregas
  FOR EACH ROW EXECUTE FUNCTION public.tg_epi_entregas_estoque();
CREATE TRIGGER epi_entregas_estoque_del BEFORE DELETE ON public.epi_entregas
  FOR EACH ROW EXECUTE FUNCTION public.tg_epi_entregas_estoque();

-- Assinatura: usuários só cancelam links ainda não assinados
CREATE OR REPLACE FUNCTION public.tg_epi_assinaturas_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.revogado_em IS NOT NULL THEN RAISE EXCEPTION 'Este pedido de assinatura já foi cancelado.'; END IF;
  IF NEW.colaborador_id IS DISTINCT FROM OLD.colaborador_id OR NEW.entregas IS DISTINCT FROM OLD.entregas OR NEW.token IS DISTINCT FROM OLD.token
     OR NEW.criado_por IS DISTINCT FROM OLD.criado_por OR NEW.criado_em IS DISTINCT FROM OLD.criado_em THEN
    RAISE EXCEPTION 'O pedido de assinatura não pode ser alterado.';
  END IF;
  IF current_user <> 'service_role' THEN
    IF OLD.assinado_em IS NOT NULL THEN RAISE EXCEPTION 'Ficha já assinada pelo colaborador não pode ser cancelada.'; END IF;
    IF NEW.nome IS DISTINCT FROM OLD.nome OR NEW.contato IS DISTINCT FROM OLD.contato OR NEW.expira_em IS DISTINCT FROM OLD.expira_em
       OR NEW.assinado_em IS DISTINCT FROM OLD.assinado_em OR NEW.assinado_nome IS DISTINCT FROM OLD.assinado_nome
       OR NEW.assinado_documento IS DISTINCT FROM OLD.assinado_documento OR NEW.assinatura_png IS DISTINCT FROM OLD.assinatura_png
       OR NEW.conteudo_hash IS DISTINCT FROM OLD.conteudo_hash OR NEW.ip IS DISTINCT FROM OLD.ip OR NEW.user_agent IS DISTINCT FROM OLD.user_agent THEN
      RAISE EXCEPTION 'A assinatura só pode ser registrada pelo link enviado ao colaborador.';
    END IF;
    IF NEW.revogado_em IS NULL THEN RAISE EXCEPTION 'Use apenas o cancelamento do link.'; END IF;
    NEW.revogado_em := now();
    NEW.revogado_por := auth.uid();
  ELSIF OLD.assinado_em IS NOT NULL AND (NEW.assinado_em IS DISTINCT FROM OLD.assinado_em OR NEW.assinatura_png IS DISTINCT FROM OLD.assinatura_png
       OR NEW.conteudo_hash IS DISTINCT FROM OLD.conteudo_hash OR NEW.assinado_nome IS DISTINCT FROM OLD.assinado_nome) THEN
    RAISE EXCEPTION 'Assinatura já registrada não pode ser alterada.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER epi_assinaturas_guard BEFORE UPDATE ON public.epi_assinaturas
  FOR EACH ROW EXECUTE FUNCTION public.tg_epi_assinaturas_guard();

-- Gera o link com todas as entregas ainda não assinadas do colaborador (cancela links pendentes anteriores)
CREATE OR REPLACE FUNCTION public.epi_link_assinatura(_colaborador_id uuid, _contato text DEFAULT NULL, _dias integer DEFAULT 7)
RETURNS public.epi_assinaturas
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE _r public.epi_assinaturas; _c record; _ids uuid[];
BEGIN
  SELECT id, nome INTO _c FROM public.sgg_colaboradores WHERE id = _colaborador_id;
  IF _c.id IS NULL THEN RAISE EXCEPTION 'Colaborador não encontrado ou sem acesso.'; END IF;
  SELECT array_agg(e.id ORDER BY e.entregue_em, e.created_at) INTO _ids FROM public.epi_entregas e
   WHERE e.colaborador_id = _colaborador_id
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
END $$;
REVOKE EXECUTE ON FUNCTION public.epi_link_assinatura(uuid, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.epi_link_assinatura(uuid, text, integer) TO authenticated;

-- Permissões do novo módulo: mesmas do SGG
INSERT INTO public.permissoes_perfil (role, modulo, ver, editar, excluir, aprovar)
SELECT role, 'epi', ver, editar, excluir, aprovar FROM public.permissoes_perfil WHERE modulo = 'sgg'
ON CONFLICT DO NOTHING;

-- Catálogo inicial (prazos sugeridos, editáveis; CA a preencher)
INSERT INTO public.epi_itens (categoria, nome, troca_dias, qtd_padrao, tamanho_tipo, observacoes) VALUES
  ('epi', 'Botina de segurança', 180, 1, 'calcado', 'Prazo sugerido; trocar antes se houver desgaste do solado ou do bico.'),
  ('epi', 'Óculos de proteção', 180, 1, 'unico', NULL),
  ('epi', 'Protetor auricular tipo plug', 90, 1, 'unico', NULL),
  ('epi', 'Protetor auricular tipo concha', 365, 1, 'unico', NULL),
  ('epi', 'Luva de vaqueta', 60, 1, 'luva', NULL),
  ('epi', 'Luva nitrílica', 30, 1, 'luva', NULL),
  ('epi', 'Capacete de segurança', 730, 1, 'unico', NULL),
  ('epi', 'Colete refletivo', 365, 1, 'camisa', NULL),
  ('epi', 'Máscara PFF2', 15, 1, 'unico', NULL),
  ('uniforme', 'Camisa polo', 180, 2, 'camisa', NULL),
  ('uniforme', 'Camisa manga longa', 180, 2, 'camisa', NULL),
  ('uniforme', 'Calça', 180, 2, 'calca', NULL),
  ('uniforme', 'Jaqueta', 365, 1, 'camisa', NULL),
  ('uniforme', 'Boné', 365, 1, 'unico', NULL);