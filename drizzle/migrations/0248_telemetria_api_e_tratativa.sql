ALTER TABLE public.telemetria_config ADD COLUMN IF NOT EXISTS powerfleet_classificacoes jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.telemetria_ocorrencias ADD COLUMN IF NOT EXISTS evidencia_api jsonb;
ALTER TABLE public.telemetria_ocorrencias ADD COLUMN IF NOT EXISTS responsavel text;
ALTER TABLE public.telemetria_ocorrencias ADD COLUMN IF NOT EXISTS prazo_em timestamptz;
CREATE OR REPLACE FUNCTION public.telemetria_registrar_tratativa(_ocorrencia uuid, _medida text, _descricao text, _status text, _responsavel text, _prazo timestamptz) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE o public.telemetria_ocorrencias; novo uuid;
BEGIN
 SELECT * INTO o FROM public.telemetria_ocorrencias WHERE id=_ocorrencia FOR UPDATE;
 IF NOT FOUND OR o.filial_id NOT IN (SELECT public.filiais_permitidas(auth.uid())) THEN RAISE EXCEPTION 'Ocorrência não disponível para tratativa'; END IF;
 IF o.status IN ('concluida','improcedente') THEN RAISE EXCEPTION 'Ocorrência encerrada não pode ser alterada'; END IF;
 IF length(trim(_medida))<1 OR length(trim(_descricao))<5 OR length(trim(_responsavel))<3 THEN RAISE EXCEPTION 'Informe medida, descrição e responsável'; END IF;
 IF _status NOT IN ('em_tratativa','concluida','improcedente') THEN RAISE EXCEPTION 'Situação inválida'; END IF;
 IF _status='em_tratativa' AND _prazo IS NULL THEN RAISE EXCEPTION 'Informe prazo para a tratativa'; END IF;
 INSERT INTO public.telemetria_tratativas(ocorrencia_id,medida,descricao,status_apos,autor) VALUES (_ocorrencia,trim(_medida),trim(_descricao),_status,auth.uid()) RETURNING id INTO novo;
 UPDATE public.telemetria_ocorrencias SET status=_status,responsavel=trim(_responsavel),prazo_em=_prazo WHERE id=_ocorrencia;
 RETURN novo;
END $$;
REVOKE ALL ON FUNCTION public.telemetria_registrar_tratativa(uuid,text,text,text,text,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.telemetria_registrar_tratativa(uuid,text,text,text,text,timestamptz) TO authenticated;