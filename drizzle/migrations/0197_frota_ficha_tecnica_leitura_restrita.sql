DROP POLICY IF EXISTS "ficha ver" ON public.frota_ficha_tecnica;
CREATE POLICY "ficha ver" ON public.frota_ficha_tecnica FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role::text <> 'motorista'));