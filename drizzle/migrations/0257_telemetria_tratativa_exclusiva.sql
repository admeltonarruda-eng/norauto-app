-- Tratativas só pela RPC auditada. Sem flags de sessão controláveis pelo cliente.
BEGIN;

REVOKE UPDATE ON public.telemetria_ocorrencias FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.telemetria_tratativas FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS "Atualizar status na filial" ON public.telemetria_ocorrencias;
DROP POLICY IF EXISTS "Registrar tratativas" ON public.telemetria_tratativas;

DROP POLICY IF EXISTS "Ver ocorrencias da filial" ON public.telemetria_ocorrencias;
CREATE POLICY "Ver ocorrencias da filial" ON public.telemetria_ocorrencias
 FOR SELECT TO authenticated USING (
   public.telemetria_pode_ver(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id)
 );
DROP POLICY IF EXISTS "Registrar ocorrencias na filial" ON public.telemetria_ocorrencias;
CREATE POLICY "Registrar ocorrencias na filial" ON public.telemetria_ocorrencias
 FOR INSERT TO authenticated WITH CHECK (
   public.telemetria_pode_ver(auth.uid())
   AND filial_id IN (SELECT public.filiais_permitidas(auth.uid()))
   AND status = 'aberta' AND criado_por = auth.uid()
 );
DROP POLICY IF EXISTS "Ver tratativas" ON public.telemetria_tratativas;
CREATE POLICY "Ver tratativas" ON public.telemetria_tratativas
 FOR SELECT TO authenticated USING (
   public.telemetria_pode_ver(auth.uid()) AND EXISTS (
     SELECT 1 FROM public.telemetria_ocorrencias o
      WHERE o.id = ocorrencia_id AND public.filial_visivel(auth.uid(), o.filial_id)
   )
 );

CREATE OR REPLACE FUNCTION public.telemetria_registrar_tratativa(
 _ocorrencia uuid, _medida text, _descricao text, _status text, _responsavel text, _prazo timestamptz
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
 u uuid := auth.uid();
 o public.telemetria_ocorrencias;
 novo uuid;
BEGIN
 IF u IS NULL OR NOT coalesce(public.telemetria_pode_ver(u), false) THEN
   RAISE EXCEPTION 'Sem permissão para registrar tratativa' USING ERRCODE = '42501';
 END IF;
 -- A função definer repete explicitamente as restrições de leitura e escrita da sessão.
 SELECT * INTO o FROM public.telemetria_ocorrencias
  WHERE id = _ocorrencia AND public.filial_visivel(u, filial_id)
    AND filial_id IN (SELECT public.filiais_permitidas(u)) FOR UPDATE;
 IF NOT FOUND THEN
   RAISE EXCEPTION 'Ocorrência não disponível para tratativa' USING ERRCODE = '42501';
 END IF;
 IF o.status IN ('concluida', 'improcedente') THEN
   RAISE EXCEPTION 'Ocorrência encerrada não pode ser alterada';
 END IF;
 IF _medida IS NULL OR length(trim(_medida)) < 1
    OR _descricao IS NULL OR length(trim(_descricao)) < 5
    OR _responsavel IS NULL OR length(trim(_responsavel)) < 3 THEN
   RAISE EXCEPTION 'Informe medida, descrição e responsável';
 END IF;
 IF _status IS NULL OR _status NOT IN ('em_tratativa', 'concluida', 'improcedente') THEN
   RAISE EXCEPTION 'Situação inválida';
 END IF;
 IF _status = 'em_tratativa' AND _prazo IS NULL THEN
   RAISE EXCEPTION 'Informe prazo para a tratativa';
 END IF;
 INSERT INTO public.telemetria_tratativas(ocorrencia_id, medida, descricao, status_apos, autor)
 VALUES (_ocorrencia, trim(_medida), trim(_descricao), _status, u) RETURNING id INTO novo;
 UPDATE public.telemetria_ocorrencias SET status = _status,
   responsavel = trim(_responsavel), prazo_em = _prazo WHERE id = o.id;
 RETURN novo;
END $$;
REVOKE ALL ON FUNCTION public.telemetria_registrar_tratativa(uuid,text,text,text,text,timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.telemetria_registrar_tratativa(uuid,text,text,text,text,timestamptz) TO authenticated;

COMMIT;
