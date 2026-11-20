create policy "autor ve seus chamados" on public.tickets
  for select to authenticated using (autor_id = auth.uid());
create policy "ti ve tudo" on public.tickets
  for all to authenticated using (
    exists (select 1 from public.user_roles
            where user_id = auth.uid()
            and role in ('ti','admin','agente'))
  );
grant delete on public.tickets to authenticated;

create or replace function public.ticket_acesso(_ticket uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role in ('ti','admin','agente'))
      or exists (select 1 from public.tickets t where t.id = _ticket and t.autor_id = auth.uid())
$$;