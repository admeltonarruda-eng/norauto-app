CREATE TABLE public.abastecimento_revalidacoes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fatura_id uuid NOT NULL REFERENCES public.frota_faturas_posto(id), filial_id uuid, conferido_por uuid NOT NULL, conferido_nome text NOT NULL, conferido_em timestamptz NOT NULL DEFAULT now(), linhas jsonb NOT NULL
);
GRANT SELECT ON public.abastecimento_revalidacoes TO authenticated;
GRANT ALL ON public.abastecimento_revalidacoes TO service_role;
ALTER TABLE public.abastecimento_revalidacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY revalidacoes_leitura ON public.abastecimento_revalidacoes FOR SELECT TO authenticated USING (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id));
CREATE TABLE public.abastecimento_exclusao_pedidos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fatura_id uuid NOT NULL REFERENCES public.frota_faturas_posto(id), abastecimento_id uuid NOT NULL, filial_id uuid, motivo text NOT NULL, dados_originais jsonb NOT NULL,
 solicitado_por uuid NOT NULL, solicitado_nome text NOT NULL, solicitado_em timestamptz NOT NULL DEFAULT now(), status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aprovado','recusado')), decidido_por uuid, decidido_nome text, decidido_em timestamptz, decisao_motivo text, ajuste_id uuid
);
GRANT SELECT ON public.abastecimento_exclusao_pedidos TO authenticated;
GRANT ALL ON public.abastecimento_exclusao_pedidos TO service_role;
ALTER TABLE public.abastecimento_exclusao_pedidos ENABLE ROW LEVEL SECURITY;
CREATE POLICY exclusao_pedidos_leitura ON public.abastecimento_exclusao_pedidos FOR SELECT TO authenticated USING (
 public.filial_visivel(auth.uid(), filial_id) AND (solicitado_por = auth.uid() OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gestor') OR public.has_role(auth.uid(),'gerente_geral'))
);
CREATE UNIQUE INDEX abastecimento_exclusao_um_pendente ON public.abastecimento_exclusao_pedidos(abastecimento_id) WHERE status = 'pendente';
CREATE FUNCTION public.abastecimento_solicitar_exclusao_conferencia(_fatura uuid, _abastecimento uuid, _motivo text, _usuario uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.frota_abastecimentos%ROWTYPE; f public.frota_faturas_posto%ROWTYPE; nid uuid; nome text;
BEGIN
 IF NOT public.abastecimento_pode_ajustar(_usuario, (SELECT filial_id FROM public.frota_abastecimentos WHERE id=_abastecimento)) THEN RAISE EXCEPTION 'Sem permissão para solicitar exclusão.'; END IF;
 IF length(trim(coalesce(_motivo,''))) < 10 THEN RAISE EXCEPTION 'Explique o motivo (mínimo 10 caracteres).'; END IF;
 SELECT * INTO f FROM public.frota_faturas_posto WHERE id=_fatura FOR UPDATE;
 IF NOT FOUND OR NOT public.filial_visivel(_usuario, f.filial_id) THEN RAISE EXCEPTION 'Fatura não encontrada ou sem acesso.'; END IF;
 IF EXISTS(SELECT 1 FROM public.frota_fatura_aprovacoes WHERE fatura_id=_fatura) THEN RAISE EXCEPTION 'Fatura já assinada.'; END IF;
 SELECT * INTO a FROM public.frota_abastecimentos WHERE id=_abastecimento FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Lançamento não encontrado.'; END IF;
 IF a.validado_fornecedor_em IS NOT NULL THEN RAISE EXCEPTION 'Lançamento validado pelo fornecedor está travado.'; END IF;
 IF a.fatura_id IS NOT NULL OR EXISTS(SELECT 1 FROM public.frota_fatura_posto_itens WHERE abastecimento_id=a.id) THEN RAISE EXCEPTION 'Lançamento já vinculado a uma fatura.'; END IF;
 IF a.data < f.periodo_inicio OR a.data > f.periodo_fim THEN RAISE EXCEPTION 'Lançamento fora do período.'; END IF;
 SELECT coalesce(nullif(full_name,''),email,'Usuário') INTO nome FROM public.profiles WHERE id=_usuario;
 INSERT INTO public.abastecimento_exclusao_pedidos(fatura_id,abastecimento_id,filial_id,motivo,dados_originais,solicitado_por,solicitado_nome) VALUES(_fatura,a.id,a.filial_id,trim(_motivo),to_jsonb(a),_usuario,coalesce(nome,'Usuário')) RETURNING id INTO nid;
 RETURN nid;
END $$;
REVOKE ALL ON FUNCTION public.abastecimento_solicitar_exclusao_conferencia(uuid,uuid,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.abastecimento_solicitar_exclusao_conferencia(uuid,uuid,text,uuid) TO service_role;
CREATE FUNCTION public.abastecimento_decidir_exclusao(_pedido uuid, _aprovar boolean, _motivo text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.abastecimento_exclusao_pedidos%ROWTYPE; a public.frota_abastecimentos%ROWTYPE; u uuid := auth.uid(); aj uuid; nome text;
BEGIN
 IF u IS NULL OR NOT (public.has_role(u,'admin') OR public.has_role(u,'gestor') OR public.has_role(u,'gerente_geral')) THEN RAISE EXCEPTION 'Só admin, gestor ou gerente geral pode autorizar.'; END IF;
 IF _aprovar IS NULL OR length(trim(coalesce(_motivo,''))) < 10 THEN RAISE EXCEPTION 'Explique a decisão (mínimo 10 caracteres).'; END IF;
 SELECT * INTO p FROM public.abastecimento_exclusao_pedidos WHERE id=_pedido FOR UPDATE;
 IF NOT FOUND OR NOT public.filial_visivel(u,p.filial_id) THEN RAISE EXCEPTION 'Pedido não encontrado ou sem acesso.'; END IF;
 IF p.status <> 'pendente' THEN RAISE EXCEPTION 'Pedido já decidido.'; END IF;
 IF _aprovar THEN
  PERFORM id FROM public.frota_faturas_posto WHERE id=p.fatura_id FOR UPDATE;
  IF EXISTS(SELECT 1 FROM public.frota_fatura_aprovacoes WHERE fatura_id=p.fatura_id) THEN RAISE EXCEPTION 'Fatura já assinada: exclusão bloqueada.'; END IF;
  SELECT * INTO a FROM public.frota_abastecimentos WHERE id=p.abastecimento_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lançamento não encontrado.'; END IF;
  IF NOT public.abastecimento_pode_ajustar(u,a.filial_id) THEN RAISE EXCEPTION 'Sem acesso para excluir este lançamento.'; END IF;
  IF to_jsonb(a) IS DISTINCT FROM p.dados_originais THEN RAISE EXCEPTION 'O lançamento mudou após o pedido. Recuse e solicite novamente com os dados atuais.'; END IF;
  IF a.validado_fornecedor_em IS NOT NULL THEN RAISE EXCEPTION 'Lançamento validado está travado.'; END IF;
  IF a.fatura_id IS NOT NULL OR EXISTS(SELECT 1 FROM public.frota_fatura_posto_itens WHERE abastecimento_id=a.id) THEN RAISE EXCEPTION 'Lançamento vinculado a fatura: exclusão bloqueada.'; END IF;
  aj := public.abastecimento_aplicar_ajuste_interno(a.id,NULL,NULL,NULL,true,'exclusao_conferencia',p.motivo || ' — Autorização: ' || trim(_motivo),'alta',false,u);
 END IF;
 SELECT coalesce(nullif(full_name,''),email,'Usuário') INTO nome FROM public.profiles WHERE id=u;
 UPDATE public.abastecimento_exclusao_pedidos SET status=CASE WHEN _aprovar THEN 'aprovado' ELSE 'recusado' END, decidido_por=u, decidido_nome=coalesce(nome,'Usuário'), decidido_em=now(), decisao_motivo=trim(_motivo), ajuste_id=aj WHERE id=p.id;
 RETURN p.id;
END $$;
REVOKE ALL ON FUNCTION public.abastecimento_decidir_exclusao(uuid,boolean,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.abastecimento_decidir_exclusao(uuid,boolean,text) TO authenticated;