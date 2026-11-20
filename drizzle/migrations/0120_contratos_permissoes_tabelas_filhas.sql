
DROP POLICY manage_qqp ON public.qqp_items;
CREATE POLICY manage_qqp ON public.qqp_items FOR ALL
  USING ((has_role(auth.uid(),'admin') OR has_role(auth.uid(),'gestor')) AND user_can_access_contract(auth.uid(), contract_id) AND tem_permissao(auth.uid(),'contratos','editar'))
  WITH CHECK ((has_role(auth.uid(),'admin') OR has_role(auth.uid(),'gestor')) AND user_can_access_contract(auth.uid(), contract_id) AND tem_permissao(auth.uid(),'contratos','editar'));
DROP POLICY bf_write ON public.billing_fronts;
CREATE POLICY bf_write ON public.billing_fronts FOR ALL
  USING (((SELECT has_role(auth.uid(),'admin')) OR (SELECT has_role(auth.uid(),'gestor')) OR (SELECT has_role(auth.uid(),'analista'))) AND (contract_id IN (SELECT my_contract_ids())) AND (SELECT tem_permissao(auth.uid(),'contratos','editar')))
  WITH CHECK ((has_role(auth.uid(),'admin') OR has_role(auth.uid(),'gestor') OR has_role(auth.uid(),'analista')) AND user_can_access_contract(auth.uid(), contract_id) AND tem_permissao(auth.uid(),'contratos','editar'));
DROP POLICY manage_cc ON public.cost_centers;
CREATE POLICY manage_cc ON public.cost_centers FOR ALL
  USING ((has_role(auth.uid(),'admin') OR has_role(auth.uid(),'gestor')) AND tem_permissao(auth.uid(),'contratos','editar'))
  WITH CHECK ((has_role(auth.uid(),'admin') OR has_role(auth.uid(),'gestor')) AND tem_permissao(auth.uid(),'contratos','editar'));
