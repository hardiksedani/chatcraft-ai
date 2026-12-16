-- ChatCraft AI phase 2: team invites, member names, delivery timestamps,
-- template details, realtime inbox and analytics.

-- Members: show a name and email in the app without reading auth.users ---------
alter table public.workspace_members add column if not exists email text;
alter table public.workspace_members add column if not exists display_name text;

update public.workspace_members m
set email = u.email,
    display_name = coalesce(u.raw_user_meta_data ->> 'full_name', split_part(u.email, '@', 1))
from auth.users u
where u.id = m.user_id and m.email is null;

create or replace function public.create_workspace(p_name text)
returns public.workspaces language plpgsql security definer set search_path = '' as $$
declare
  ws public.workspaces;
  u record;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  select email, raw_user_meta_data ->> 'full_name' as full_name into u from auth.users where id = auth.uid();
  insert into public.workspaces (name, owner_id) values (trim(p_name), auth.uid()) returning * into ws;
  insert into public.workspace_members (workspace_id, user_id, role, email, display_name)
  values (ws.id, auth.uid(), 'owner', u.email, coalesce(u.full_name, split_part(u.email, '@', 1)));
  return ws;
end;
$$;

-- Invites ------------------------------------------------------------------------
-- Admins create an invite link for an email address. Only a SHA-256 hash of the
-- link's token is stored. Accepting happens server-side (service role) after
-- checking the signed-in user's email matches.
create table public.workspace_invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null check (email = lower(email)),
  role text not null default 'agent' check (role in ('admin', 'agent')),
  token_hash text not null unique,
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  revoked_at timestamptz
);
create index workspace_invites_workspace_idx on public.workspace_invites (workspace_id, created_at desc);

alter table public.workspace_invites enable row level security;
create policy "Admins view invites" on public.workspace_invites
  for select using (public.is_workspace_admin(workspace_id));

-- Messages: when each outbound message was delivered and read -------------------
alter table public.wa_messages add column if not exists delivered_at timestamptz;
alter table public.wa_messages add column if not exists read_at timestamptz;
create index if not exists wa_messages_workspace_created_idx on public.wa_messages (workspace_id, created_at);

-- Templates: keep Meta's full component list for variables and previews ---------
alter table public.wa_templates add column if not exists components jsonb not null default '[]';
alter table public.wa_templates add column if not exists param_count integer not null default 0;
alter table public.wa_templates add column if not exists synced_at timestamptz;

-- Conversations: filter by assignee quickly ----------------------------------------
create index if not exists wa_conversations_assignee_idx
  on public.wa_conversations (workspace_id, assigned_to, last_message_at desc);

-- Realtime: stream inbox changes to members (RLS still applies) -------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'wa_messages'
    ) then
      alter publication supabase_realtime add table public.wa_messages;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'wa_conversations'
    ) then
      alter publication supabase_realtime add table public.wa_conversations;
    end if;
  end if;
end $$;

-- Analytics ---------------------------------------------------------------------------
-- Runs with the caller's rights, so RLS limits it to workspaces they belong to.
create or replace function public.wa_analytics(p_workspace uuid, p_days integer default 30)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with bounds as (
    select (current_date - (greatest(1, least(p_days, 365)) - 1))::timestamptz as since
  ),
  msgs as (
    select m.* from public.wa_messages m, bounds b
    where m.workspace_id = p_workspace and m.created_at >= b.since
  ),
  daily as (
    select d::date as day,
      count(m.id) filter (where m.direction = 'in') as inbound,
      count(m.id) filter (where m.direction = 'out') as outbound
    from bounds b
    cross join generate_series(b.since, current_date::timestamptz, interval '1 day') d
    left join msgs m on m.created_at >= d and m.created_at < d + interval '1 day'
    group by d order by d
  ),
  outbound as (
    select
      count(*) as total,
      count(*) filter (where status in ('sent', 'delivered', 'read')) as sent,
      count(*) filter (where status in ('delivered', 'read')) as delivered,
      count(*) filter (where status = 'read') as read,
      count(*) filter (where status = 'failed') as failed
    from msgs where direction = 'out'
  ),
  by_source as (
    select coalesce(via, 'manual') as via, count(*) as n from msgs where direction = 'out' group by 1
  ),
  -- First human reply after each inbound message, within 24 hours.
  replies as (
    select extract(epoch from (
      select min(o.created_at) from public.wa_messages o
      where o.conversation_id = i.conversation_id and o.direction = 'out'
        and o.via in ('manual', 'api') and o.created_at > i.created_at
        and o.created_at < i.created_at + interval '24 hours'
    ) - i.created_at) as seconds
    from msgs i where i.direction = 'in'
  )
  select jsonb_build_object(
    'days', greatest(1, least(p_days, 365)),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'inbound', inbound, 'outbound', outbound)) from daily), '[]'),
    'outbound', (select to_jsonb(outbound) from outbound),
    'by_source', coalesce((select jsonb_object_agg(via, n) from by_source), '{}'),
    'inbound_total', (select count(*) from msgs where direction = 'in'),
    'new_contacts', (
      select count(*) from public.wa_contacts c, bounds b
      where c.workspace_id = p_workspace and c.created_at >= b.since
    ),
    'conversations_open', (
      select count(*) from public.wa_conversations c where c.workspace_id = p_workspace and c.status = 'open'
    ),
    'conversations_unassigned', (
      select count(*) from public.wa_conversations c
      where c.workspace_id = p_workspace and c.status = 'open' and c.assigned_to is null
    ),
    'median_first_reply_seconds', (
      select percentile_cont(0.5) within group (order by seconds) from replies where seconds is not null
    ),
    'replied_inbound', (select count(*) from replies where seconds is not null)
  );
$$;

grant execute on function public.wa_analytics(uuid, integer) to authenticated;
