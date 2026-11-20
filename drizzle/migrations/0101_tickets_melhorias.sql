create sequence public.tickets_protocolo_seq;

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  protocolo text unique not null default ('CH-' || to_char(now(),'YYYY') || '-' || lpad(nextval('public.tickets_protocolo_seq')::text, 4, '0')),
  autor_id uuid not null default auth.uid(),
  area text not null,
  tipo text not null,
  titulo text not null,
  descricao text,
  status text not null default 'rascunho' check (status in ('rascunho','em_analise','aguardando_aprovacao','em_execucao','concluido','recusado','cancelado')),
  risco text check (risco in ('baixo','medio','alto')),
  confianca_risco numeric check (confianca_risco between 0 and 1),
  justificativa_risco text,
  execucao_tipo text check (execucao_tipo in ('humano','ia_assistida')),
  aprovado_por uuid,
  aprovado_em timestamptz,
  parent_ticket_id uuid references public.tickets(id),
  sla_prazo timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.ticket_conversations (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid references public.tickets(id) on delete cascade,
  autor_id uuid not null default auth.uid(),
  papel text not null check (papel in ('user','assistant')),
  conteudo text not null,
  anexos jsonb,
  created_at timestamptz not null default now()
);

create table public.ticket_attachments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid references public.tickets(id) on delete cascade,
  storage_path text not null,
  mime text,
  legenda text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.ticket_events (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references public.tickets(id),
  ator_tipo text not null check (ator_tipo in ('user','agente','ia','sistema')),
  ator_id uuid,
  acao text not null,
  detalhe jsonb,
  created_at timestamptz not null default now()
);

create table public.ticket_changes (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id),
  commit_sha text,
  branch text,
  arquivos_alterados text[],
  diff_resumo text,
  aplicado_por uuid,
  aprovado_por uuid,
  rollback_disponivel boolean not null default true,
  created_at timestamptz not null default now()
);

create index on public.tickets(autor_id);
create index on public.ticket_conversations(ticket_id);
create index on public.ticket_attachments(ticket_id);
create index on public.ticket_events(ticket_id);
create index on public.ticket_changes(ticket_id);

grant select, insert, update on public.tickets to authenticated;
grant usage on sequence public.tickets_protocolo_seq to authenticated;
grant select, insert on public.ticket_conversations, public.ticket_attachments, public.ticket_events to authenticated;
grant select, insert, update on public.ticket_changes to authenticated;
grant all on public.tickets, public.ticket_conversations, public.ticket_attachments, public.ticket_events, public.ticket_changes to service_role;
grant all on sequence public.tickets_protocolo_seq to service_role;

alter table public.tickets enable row level security;
alter table public.ticket_conversations enable row level security;
alter table public.ticket_attachments enable row level security;
alter table public.ticket_events enable row level security;
alter table public.ticket_changes enable row level security;

create or replace function public.ticket_acesso(_ticket uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role(auth.uid(),'admin')
      or exists (select 1 from public.tickets t where t.id = _ticket and t.autor_id = auth.uid())
$$;
revoke execute on function public.ticket_acesso(uuid) from anon, public;
grant execute on function public.ticket_acesso(uuid) to authenticated;

create policy "tickets: autor ou admin lê" on public.tickets for select to authenticated
  using (autor_id = auth.uid() or public.has_role(auth.uid(),'admin'));
create policy "tickets: autor cria" on public.tickets for insert to authenticated
  with check (autor_id = auth.uid());
create policy "tickets: autor edita rascunho, admin tudo" on public.tickets for update to authenticated
  using ((autor_id = auth.uid() and status = 'rascunho') or public.has_role(auth.uid(),'admin'))
  with check (autor_id = auth.uid() or public.has_role(auth.uid(),'admin'));

create policy "conversa: lê" on public.ticket_conversations for select to authenticated
  using (autor_id = auth.uid() or (ticket_id is not null and public.ticket_acesso(ticket_id)));
create policy "conversa: grava" on public.ticket_conversations for insert to authenticated
  with check (autor_id = auth.uid() and (ticket_id is null or public.ticket_acesso(ticket_id)));

create policy "anexos: lê" on public.ticket_attachments for select to authenticated
  using (created_by = auth.uid() or (ticket_id is not null and public.ticket_acesso(ticket_id)));
create policy "anexos: grava" on public.ticket_attachments for insert to authenticated
  with check (created_by = auth.uid() and (ticket_id is null or public.ticket_acesso(ticket_id)));

create policy "eventos: lê" on public.ticket_events for select to authenticated
  using (public.ticket_acesso(ticket_id));
create policy "eventos: registra" on public.ticket_events for insert to authenticated
  with check (public.ticket_acesso(ticket_id) and (ator_id is null or ator_id = auth.uid()));

create policy "alterações: lê" on public.ticket_changes for select to authenticated
  using (public.ticket_acesso(ticket_id));
create policy "alterações: admin grava" on public.ticket_changes for insert to authenticated
  with check (public.has_role(auth.uid(),'admin'));
create policy "alterações: admin edita" on public.ticket_changes for update to authenticated
  using (public.has_role(auth.uid(),'admin'));

create or replace function public.tickets_touch() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
create trigger tickets_touch before update on public.tickets for each row execute function public.tickets_touch();

create or replace function public.ticket_events_imutavel() returns trigger language plpgsql set search_path = public as $$
begin raise exception 'A trilha de auditoria do chamado não pode ser alterada'; end $$;
create trigger ticket_events_imutavel before update or delete on public.ticket_events for each row execute function public.ticket_events_imutavel();

create policy "ticket-anexos: dono envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'ticket-anexos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "ticket-anexos: dono ou admin lê" on storage.objects for select to authenticated
  using (bucket_id = 'ticket-anexos' and ((storage.foldername(name))[1] = auth.uid()::text or public.has_role(auth.uid(),'admin')));