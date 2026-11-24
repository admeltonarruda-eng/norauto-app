DROP POLICY IF EXISTS "prod_class_ver" ON public.produto_classificacoes;
CREATE POLICY "prod_class_ver" ON public.produto_classificacoes FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (SELECT auth.uid())));