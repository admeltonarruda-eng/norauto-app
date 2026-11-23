DROP FUNCTION IF EXISTS public.sgq_recadastrar_base(uuid,text);
CREATE OR REPLACE FUNCTION public.sgq_recadastrar_base(_documento uuid, _path text, _motivo text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE d public.sgq_documentos; b public.sgq_versoes; v uuid; n integer;
BEGIN
  SELECT * INTO d FROM public.sgq_documentos WHERE id=_documento FOR UPDATE;
  IF NOT FOUND OR NOT public.sgq_acesso('editar',d.filial_id) THEN RAISE EXCEPTION 'Documento não acessível.'; END IF;
  IF length(trim(coalesce(_motivo,'')))<5 THEN RAISE EXCEPTION 'Informe o motivo do recadastro.'; END IF;
  SELECT * INTO b FROM public.sgq_versoes WHERE documento_id=_documento AND numero=1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Documento sem arquivo base.'; END IF;
  IF b.revisao='000' OR EXISTS(SELECT 1 FROM public.sgq_versoes WHERE documento_id=_documento AND revisao='000') THEN RAISE EXCEPTION 'A base deste documento já está como revisão 000.'; END IF;
  IF split_part(_path,'/',1)<>_documento::text OR split_part(_path,'/',2)<>auth.uid()::text OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='sgq-documentos' AND name=_path) THEN RAISE EXCEPTION 'Cópia do arquivo base não encontrada no local autorizado.'; END IF;
  SELECT max(numero)+1 INTO n FROM public.sgq_versoes WHERE documento_id=_documento;
  INSERT INTO public.sgq_versoes(documento_id,numero,revisao,arquivo_path,arquivo_nome,sha256,texto,observacao,enviado_por)
  VALUES(_documento,n,'000',_path,b.arquivo_nome,b.sha256,b.texto,
    left(format(E'Recadastro da base original como revisão 000. Cópia byte a byte do arquivo da versão nº 1 (revisão %s, SHA-256 %s), que permanece no histórico. Motivo: %s',b.revisao,b.sha256,trim(_motivo)),5000),auth.uid())
  RETURNING id INTO v;
  INSERT INTO public.sgq_auditoria(documento_id,versao_id,evento,detalhes,usuario_id)
  VALUES(_documento,v,'base_recadastrada_000',jsonb_build_object('versao_origem',b.id,'numero_origem',b.numero,'revisao_anterior',b.revisao,'revisao_nova','000','numero_novo',n,'sha256',b.sha256,'motivo',trim(_motivo)),auth.uid());
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.sgq_recadastrar_base(uuid,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.sgq_recadastrar_base(uuid,text,text) TO authenticated;