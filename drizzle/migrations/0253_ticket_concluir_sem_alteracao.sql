create or replace function public.ticket_mudar_status(_ticket uuid, _novo text, _motivo text default null, _detalhe jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
declare t public.tickets; permitido boolean; sem_alt boolean := coalesce((_detalhe->>'sem_alteracao')::boolean, false);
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
    if sem_alt then
      if t.status not in ('em_analise','aguardando_aprovacao','em_execucao') then raise exception 'Este chamado não pode ser concluído'; end if;
      if coalesce(trim(_motivo),'') = '' then raise exception 'Informe o motivo da conclusão sem alteração'; end if;
    else
      if t.aprovado_por is null then raise exception 'Conclusão exige aprovação humana do merge'; end if;
      if not exists (select 1 from public.ticket_changes c where c.ticket_id = _ticket and c.commit_anterior is not null) then
        raise exception 'Conclusão exige alteração registrada com commit anterior (rollback)';
      end if;
    end if;
  end if;
  perform set_config('app.ticket_status_rpc','1', true);
  update public.tickets set status = _novo,
    execucao_tipo = case when _novo = 'concluido' and t.auto_aplicavel and not sem_alt then 'ia_assistida' else execucao_tipo end
  where id = _ticket;
  perform set_config('app.ticket_status_rpc','', true);
  insert into public.ticket_events(ticket_id, ator_tipo, ator_id, acao, detalhe)
  values (_ticket, 'user', auth.uid(), 'status:' || t.status || '→' || _novo,
          coalesce(_detalhe,'{}'::jsonb) || jsonb_build_object('motivo', _motivo));
end $$;
revoke execute on function public.ticket_mudar_status(uuid,text,text,jsonb) from anon, public;
grant execute on function public.ticket_mudar_status(uuid,text,text,jsonb) to authenticated, service_role;