CREATE TABLE public.cliente_logos (
  cnpj_raiz text PRIMARY KEY CHECK (cnpj_raiz ~ '^[0-9]{8}$'),
  cliente_nome text NOT NULL,
  logo_url text NOT NULL,
  fonte text,
  atualizado_por uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cliente_logos TO authenticated;
GRANT ALL ON public.cliente_logos TO service_role;
ALTER TABLE public.cliente_logos ENABLE ROW LEVEL SECURITY;

-- Leitura: só quem enxerga algum contrato desse cliente (RLS de contracts filtra por papel × filial)
CREATE POLICY "cliente_logos_select" ON public.cliente_logos FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR EXISTS (
    SELECT 1 FROM public.contracts c
    WHERE left(regexp_replace(coalesce(c.cnpj,''), '\D', '', 'g'), 8) = cliente_logos.cnpj_raiz
  )
);
CREATE POLICY "cliente_logos_write" ON public.cliente_logos FOR ALL TO authenticated
USING (public.has_role(auth.uid(),'admin'::app_role) OR public.has_role(auth.uid(),'gestor'::app_role) OR public.has_role(auth.uid(),'gerente_geral'::app_role))
WITH CHECK (public.has_role(auth.uid(),'admin'::app_role) OR public.has_role(auth.uid(),'gestor'::app_role) OR public.has_role(auth.uid(),'gerente_geral'::app_role));

CREATE POLICY "client_logos_upload" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'client-logos' AND (public.has_role(auth.uid(),'admin'::app_role) OR public.has_role(auth.uid(),'gestor'::app_role) OR public.has_role(auth.uid(),'gerente_geral'::app_role)));
CREATE POLICY "client_logos_update" ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'client-logos' AND (public.has_role(auth.uid(),'admin'::app_role) OR public.has_role(auth.uid(),'gestor'::app_role) OR public.has_role(auth.uid(),'gerente_geral'::app_role)));
CREATE POLICY "client_logos_delete" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'client-logos' AND (public.has_role(auth.uid(),'admin'::app_role) OR public.has_role(auth.uid(),'gestor'::app_role) OR public.has_role(auth.uid(),'gerente_geral'::app_role)));