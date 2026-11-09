CREATE POLICY frota_pneus_insert_permitidas ON public.frota_pneus FOR INSERT TO authenticated
  WITH CHECK (public.sgg_pode(auth.uid()) AND filial_id IN (SELECT public.filiais_permitidas(auth.uid())));
CREATE POLICY frota_pneus_select_permitidas ON public.frota_pneus FOR SELECT TO authenticated
  USING (public.sgg_pode(auth.uid()) AND filial_id IN (SELECT public.filiais_permitidas(auth.uid())));
CREATE POLICY frota_pneu_mov_insert_permitidas ON public.frota_pneu_movimentos FOR INSERT TO authenticated
  WITH CHECK (public.sgg_pode(auth.uid()) AND filial_id IN (SELECT public.filiais_permitidas(auth.uid())));