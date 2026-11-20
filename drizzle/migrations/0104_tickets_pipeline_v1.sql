alter table public.tickets add column if not exists spec jsonb;
alter table public.tickets add column if not exists auto_aplicavel boolean not null default false;
alter table public.tickets add column if not exists motivos_portao text[];
alter table public.ticket_changes add column if not exists commit_anterior text;
alter table public.ticket_changes add column if not exists flag_chave text;
alter table public.ticket_changes add column if not exists revertido_em timestamptz;
alter table public.ticket_changes add column if not exists revert_solicitado_em timestamptz;
alter table public.ticket_changes add column if not exists pr_url text;

create or replace function public.ticket_eh_ti() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role in ('ti','admin','agente'))
$$;
revoke execute on function public.ticket_eh_ti() from anon, public;
grant execute on function public.ticket_eh_ti() to authenticated;

-- Portão de risco no banco (mesmas listas do módulo pipeline-risco)
create or replace function public.tickets_portao_risco() returns trigger language plpgsql set search_path = public as $$
declare arq text; motivos text[] := '{}';
begin
  if new.risco is distinct from 'baixo' then motivos := motivos || ('risco ' || coalesce(new.risco,'não classificado')); end if;
  if new.spec is null or jsonb_array_length(coalesce(new.spec->'arquivos','[]'::jsonb)) = 0 then motivos := motivos || 'sem arquivos no spec'::text; end if;
  for arq in select jsonb_array_elements_text(coalesce(new.spec->'arquivos','[]'::jsonb)) loop
    if arq ~* '(^|/)(drizzle|supabase)/migrations/|\.sql$|(^|/)supabase/functions/|(^|/)src/integrations/|(auth|login|session|identity|permiss|rls|policy)|(^|/)\.env|secret|(pagamento|payment|stripe|paddle|billing)|\.server\.ts$|\.functions\.ts$|(^|/)src/routes/api/' then
      motivos := motivos || (arq || ': bloqueado');
    elsif not (arq ~ '^src/components/.+\.(tsx|ts|css)$' or (arq ~ '^src/routes/.+\.tsx$' and arq !~ '^src/routes/api/') or arq ~ '^src/pages/.+\.tsx$' or arq = 'src/styles.css') then
      motivos := motivos || (arq || ': fora da lista permitida');
    end if;
  end loop;
  if new.auto_aplicavel and cardinality(motivos) > 0 then new.auto_aplicavel := false; end if;
  new.motivos_portao := motivos;
  return new;
end $$;
create trigger tickets_portao_risco before insert or update of risco, spec, auto_aplicavel on public.tickets
  for each row execute function public.tickets_portao_risco();

-- Status só pela função
create or replace function public.tickets_bloqueia_status() returns trigger language plpgsql set search_path = public as $$
begin
  if new.status is distinct from old.status and coalesce(current_setting('app.ticket_status_rpc', true),'') <> '1'
     and current_user not in ('service_role','postgres') then
    raise exception 'O status do chamado muda só pela função ticket_mudar_status';
  end if;
  return new;
end $$;
create trigger tickets_bloqueia_status before update on public.tickets for each row execute function public.tickets_bloqueia_status();

create or replace function public.ticket_mudar_status(_ticket uuid, _novo text, _motivo text default null, _detalhe jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
declare t public.tickets; permitido boolean;
begin
  select * into t from public.tickets where id = _ticket for update;
  if not found then raise exception 'Chamado não encontrado'; end if;
  if _novo in ('em_analise') and t.status = 'rascunho' and t.autor_id = auth.uid() then permitido := true;
  elsif _novo = 'cancelado' and t.autor_id = auth.uid() and t.status in ('rascunho','em_analise') then permitido := true;
  else permitido := public.ticket_eh_ti(); end if;
  if not permitido then raise exception 'Sem permissão para mudar o status deste chamado'; end if;
  if (_novo in ('recusado','cancelado') or (_novo = 'em_analise' and t.status <> 'rascunho')) and coalesce(trim(_motivo),'') = '' then
    raise exception 'Informe o motivo';
  end if;
  if _novo = 'concluido' then
    if t.aprovado_por is null then raise exception 'Conclusão exige aprovação humana do merge'; end if;
    if not exists (select 1 from public.ticket_changes c where c.ticket_id = _ticket and c.commit_anterior is not null) then
      raise exception 'Conclusão exige alteração registrada com commit anterior (rollback)';
    end if;
  end if;
  perform set_config('app.ticket_status_rpc','1', true);
  update public.tickets set status = _novo,
    execucao_tipo = case when _novo = 'concluido' and t.auto_aplicavel then 'ia_assistida' else execucao_tipo end
  where id = _ticket;
  perform set_config('app.ticket_status_rpc','', true);
  insert into public.ticket_events(ticket_id, ator_tipo, ator_id, acao, detalhe)
  values (_ticket, 'user', auth.uid(), 'status:' || t.status || '→' || _novo,
          coalesce(_detalhe,'{}'::jsonb) || jsonb_build_object('motivo', _motivo));
end $$;
revoke execute on function public.ticket_mudar_status(uuid,text,text,jsonb) from anon, public;
grant execute on function public.ticket_mudar_status(uuid,text,text,jsonb) to authenticated;

-- Aprovação humana do merge
create or replace function public.ticket_aprovar_merge(_ticket uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.ticket_eh_ti() then raise exception 'Só TI, admin ou agente aprovam'; end if;
  if not exists (select 1 from public.ticket_changes where ticket_id = _ticket and commit_anterior is not null) then
    raise exception 'Sem commit anterior registrado não há rollback — aprovação bloqueada';
  end if;
  update public.tickets set aprovado_por = auth.uid(), aprovado_em = now() where id = _ticket;
  insert into public.ticket_events(ticket_id, ator_tipo, ator_id, acao) values (_ticket,'user',auth.uid(),'aprovado');
end $$;
revoke execute on function public.ticket_aprovar_merge(uuid) from anon, public;
grant execute on function public.ticket_aprovar_merge(uuid) to authenticated;

-- Pedido de reversão (1 clique)
create or replace function public.ticket_pedir_revert(_change uuid, _motivo text) returns void language plpgsql security definer set search_path = public as $$
declare c public.ticket_changes;
begin
  if not public.ticket_eh_ti() then raise exception 'Só TI, admin ou agente revertem'; end if;
  if coalesce(trim(_motivo),'') = '' then raise exception 'Informe o motivo'; end if;
  select * into c from public.ticket_changes where id = _change;
  if not found then raise exception 'Alteração não encontrada'; end if;
  if c.commit_anterior is null then raise exception 'Alteração sem commit anterior'; end if;
  update public.ticket_changes set revert_solicitado_em = now() where id = _change;
  update public.feature_flags set desligada = true where chave = c.flag_chave;
  insert into public.ticket_events(ticket_id, ator_tipo, ator_id, acao, detalhe)
  values (c.ticket_id,'user',auth.uid(),'revert_solicitado', jsonb_build_object('change', _change, 'commit_anterior', c.commit_anterior, 'motivo', _motivo));
end $$;

create table public.feature_flags (
  chave text primary key,
  ticket_id uuid references public.tickets(id),
  solicitante_id uuid not null,
  liberar_todos_em timestamptz not null default (now() + interval '48 hours'),
  desligada boolean not null default false,
  created_at timestamptz not null default now()
);
grant select on public.feature_flags to authenticated;
grant insert, update on public.feature_flags to authenticated;
grant all on public.feature_flags to service_role;
alter table public.feature_flags enable row level security;
create policy "flags: todos leem" on public.feature_flags for select to authenticated using (true);
create policy "flags: ti grava" on public.feature_flags for insert to authenticated with check (public.ticket_eh_ti());
create policy "flags: ti edita" on public.feature_flags for update to authenticated using (public.ticket_eh_ti());

revoke execute on function public.ticket_pedir_revert(uuid,text) from anon, public;
grant execute on function public.ticket_pedir_revert(uuid,text) to authenticated;
revoke execute on function public.tickets_portao_risco() from anon, public, authenticated;
revoke execute on function public.tickets_bloqueia_status() from anon, public, authenticated;