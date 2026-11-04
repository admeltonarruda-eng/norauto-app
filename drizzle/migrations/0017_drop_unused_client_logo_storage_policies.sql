DROP POLICY IF EXISTS "client_logos_upload" ON storage.objects;
DROP POLICY IF EXISTS "client_logos_update" ON storage.objects;
DROP POLICY IF EXISTS "client_logos_delete" ON storage.objects;
COMMENT ON COLUMN public.cliente_logos.logo_url IS 'CDN URL of a found logo, or a small PNG data URL uploaded by an admin/gestor/gerente geral (resized in the browser).';