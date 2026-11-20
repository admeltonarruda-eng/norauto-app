ALTER TABLE public.tickets ADD COLUMN IF NOT EXISTS tela_rota text;
ALTER TABLE public.tickets ADD COLUMN IF NOT EXISTS prioridade text NOT NULL DEFAULT 'media';
ALTER TABLE public.tickets ADD COLUMN IF NOT EXISTS criterios_aceite text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.tickets ADD CONSTRAINT tickets_prioridade_ck CHECK (prioridade IN ('baixa','media','alta','critica'));
CREATE POLICY "ticket-anexos: equipe do chamado lê" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'ticket-anexos' AND (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$' AND public.ticket_acesso(((storage.foldername(name))[2])::uuid));