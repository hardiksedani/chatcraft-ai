-- ChatCraft AI: workspaces (tenants) and their members.
--
-- Each customer business is a workspace. Every other table carries a
-- workspace_id, and Row Level Security lets only that workspace's members
-- see or change its rows.

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'agent' check (role in ('owner', 'admin', 'agent')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_members_user_idx on public.workspace_members (user_id);

-- Helpers used by every RLS policy. SECURITY DEFINER so they can read
-- workspace_members without recursing into its own policies.
create or replace function public.is_workspace_member(ws uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_workspace_admin(ws uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = auth.uid() and m.role in ('owner', 'admin')
  );
$$;

-- Create a workspace and make the caller its owner, in one step.
create or replace function public.create_workspace(p_name text)
returns public.workspaces language plpgsql security definer set search_path = '' as $$
declare
  ws public.workspaces;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  insert into public.workspaces (name, owner_id) values (trim(p_name), auth.uid()) returning * into ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (ws.id, auth.uid(), 'owner');
  return ws;
end;
$$;

revoke all on function public.create_workspace(text) from public;
grant execute on function public.create_workspace(text) to authenticated;

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;

create policy "Members view their workspaces" on public.workspaces
  for select using (public.is_workspace_member(id));
create policy "Admins rename their workspaces" on public.workspaces
  for update using (public.is_workspace_admin(id)) with check (public.is_workspace_admin(id));

create policy "Members view their teammates" on public.workspace_members
  for select using (public.is_workspace_member(workspace_id));
