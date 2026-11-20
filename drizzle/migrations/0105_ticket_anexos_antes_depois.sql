alter table public.ticket_attachments add column if not exists momento text check (momento in ('antes','depois'));
alter table public.ticket_attachments add column if not exists change_id uuid references public.ticket_changes(id);
alter table public.ticket_attachments add column if not exists url_origem text;
create index if not exists ticket_attachments_change_idx on public.ticket_attachments(change_id);