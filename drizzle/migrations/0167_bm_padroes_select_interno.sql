DROP POLICY IF EXISTS "Ver padrões de BM" ON public.bm_padroes;
CREATE POLICY "Ver padrões de BM" ON public.bm_padroes FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role::text IN ('admin','gestor','fiscal','analista','gerente_geral')));