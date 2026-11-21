ALTER POLICY ctrl_importar ON public.ctrl_importacoes WITH CHECK (
 importado_por = auth.uid()
 AND public.tem_permissao(auth.uid(), 'controladoria_' || modulo, 'editar')
 AND EXISTS (SELECT 1 FROM public.contracts c WHERE c.id = ctrl_importacoes.contract_id AND c.filial_id = ctrl_importacoes.filial_id
 AND (public.ve_tudo(auth.uid()) OR c.filial_id IN (SELECT public.filiais_permitidas(auth.uid()))
 OR EXISTS (SELECT 1 FROM public.contract_filiais cf WHERE cf.contract_id = c.id AND cf.filial_id IN (SELECT public.filiais_permitidas(auth.uid())))))
);