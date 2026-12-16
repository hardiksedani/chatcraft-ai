-- ChatCraft AI phase 3: broadcast campaigns, drip sequences, a per-minute job
-- queue (chatbot delays, reminders), AI replies with human handoff.
--
-- The scheduler is /api/cron/tick. Call it every minute (see README, "Scheduler").

-- Messages: AI replies get their own source, and campaign messages remember their campaign
alter table public.wa_messages drop constraint if exists wa_messages_via_check;
alter table public.wa_messages add constraint wa_messages_via_check
  check (via in ('manual', 'automation', 'chatbot', 'campaign', 'flow', 'api', 'ai'));

-- Settings: AI replies ----------------------------------------------------------------
alter table public.wa_settings add column if not exists ai_enabled boolean not null default false;
alter table public.wa_settings add column if not exists ai_instructions text not null default '';
alter table public.wa_settings add column if not exists ai_knowledge text not null default '';
alter table public.wa_settings add column if not exists ai_handoff_message text not null
  default 'Thanks for your patience. A member of our team will reply shortly.';

-- Conversations: AI pauses once a person takes over -----------------------------------
alter table public.wa_conversations add column if not exists ai_paused boolean not null default false;
alter table public.wa_conversations add column if not exists needs_human boolean not null default false;
alter table public.wa_conversations add column if not exists handoff_reason text;

-- Chatbot sessions can sleep on a delay step ------------------------------------------
alter table public.wa_chatbot_sessions add column if not exists resume_at timestamptz;

-- Campaigns -----------------------------------------------------------------------------
create table public.wa_campaigns (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  template_name text not null,
  template_language text,
  -- Template variables; {{name}}, {{phone}} and {{attr.key}} are filled per contact.
  params text[] not null default '{}',
  -- { "tags": ["vip"], "match": "any" | "all" }. No tags means every subscribed contact.
  audience jsonb not null default '{}',
  status text not null default 'draft'
    check (status in ('draft', 'scheduled', 'sending', 'paused', 'completed', 'cancelled')),
  rate_per_minute integer not null default 60 check (rate_per_minute between 1 and 1000),
  scheduled_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index wa_campaigns_workspace_idx on public.wa_campaigns (workspace_id, created_at desc);
create index wa_campaigns_due_idx on public.wa_campaigns (status, scheduled_at);

create table public.wa_campaign_recipients (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  campaign_id uuid not null references public.wa_campaigns(id) on delete cascade,
  contact_id uuid not null references public.wa_contacts(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  message_id uuid references public.wa_messages(id) on delete set null,
  error text,
  locked_until timestamptz,
  sent_at timestamptz,
  unique (campaign_id, contact_id)
);
create index wa_campaign_recipients_queue_idx on public.wa_campaign_recipients (campaign_id, status);

alter table public.wa_messages add column if not exists campaign_id uuid
  references public.wa_campaigns(id) on delete set null;
create index if not exists wa_messages_campaign_idx on public.wa_messages (campaign_id) where campaign_id is not null;

-- Drip sequences --------------------------------------------------------------------------
-- steps: [{ "delay_minutes": 0, "type": "template" | "text", "template": "...", "params": [], "text": "..." }]
create table public.wa_drips (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  enabled boolean not null default false,
  trigger_type text not null check (trigger_type in ('new_contact', 'tag_added', 'keyword')),
  trigger_value text,
  steps jsonb not null default '[]',
  enrolled_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index wa_drips_workspace_idx on public.wa_drips (workspace_id, trigger_type) where enabled;

create table public.wa_drip_enrollments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  drip_id uuid not null references public.wa_drips(id) on delete cascade,
  contact_id uuid not null references public.wa_contacts(id) on delete cascade,
  next_step integer not null default 0,
  next_run_at timestamptz not null default now(),
  status text not null default 'active' check (status in ('active', 'completed', 'cancelled')),
  locked_until timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  -- A contact goes through each sequence once.
  unique (drip_id, contact_id)
);
create index wa_drip_enrollments_due_idx on public.wa_drip_enrollments (next_run_at) where status = 'active';

-- Job queue (chatbot delays now, booking reminders in phase 4) ---------------------------
-- Written and read only by the server (service role): RLS on, no policies.
create table public.wa_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  kind text not null,
  payload jsonb not null default '{}',
  run_at timestamptz not null,
  attempts integer not null default 0,
  locked_until timestamptz,
  done_at timestamptz,
  error text,
  created_at timestamptz not null default now()
);
create index wa_jobs_due_idx on public.wa_jobs (run_at) where done_at is null;

-- Row Level Security ------------------------------------------------------------------------
alter table public.wa_campaigns enable row level security;
alter table public.wa_campaign_recipients enable row level security;
alter table public.wa_drips enable row level security;
alter table public.wa_drip_enrollments enable row level security;
alter table public.wa_jobs enable row level security;

do $$
declare t text;
begin
  foreach t in array array['wa_campaigns', 'wa_campaign_recipients', 'wa_drips', 'wa_drip_enrollments'] loop
    execute format(
      'create policy "Members manage %1$s" on public.%1$I for all
         using (public.is_workspace_member(workspace_id))
         with check (public.is_workspace_member(workspace_id))', t);
  end loop;
end $$;

-- Campaign numbers in one query (runs as the caller, so RLS applies) -----------------------
create or replace function public.campaign_stats(p_workspace uuid)
returns table (
  campaign_id uuid, total bigint, pending bigint, sent bigint, failed bigint, skipped bigint,
  delivered bigint, read bigint
)
language sql stable security invoker set search_path = '' as $$
  select
    r.campaign_id,
    count(*),
    count(*) filter (where r.status in ('pending', 'sending')),
    count(*) filter (where r.status = 'sent'),
    count(*) filter (where r.status = 'failed' or m.status = 'failed'),
    count(*) filter (where r.status = 'skipped'),
    count(*) filter (where m.status in ('delivered', 'read')),
    count(*) filter (where m.status = 'read')
  from public.wa_campaign_recipients r
  left join public.wa_messages m on m.id = r.message_id
  where r.workspace_id = p_workspace
  group by r.campaign_id;
$$;

-- Queue claims for the scheduler. "for update skip locked" lets two overlapping ticks
-- run without sending anything twice. Only the service role may call these.
create or replace function public.claim_campaign_recipients(p_campaign uuid, p_limit integer)
returns setof public.wa_campaign_recipients
language sql security definer set search_path = '' as $$
  update public.wa_campaign_recipients r
  set status = 'sending', locked_until = now() + interval '3 minutes'
  where r.id in (
    select id from public.wa_campaign_recipients
    where campaign_id = p_campaign
      and (status = 'pending' or (status = 'sending' and locked_until < now()))
    order by id
    limit p_limit
    for update skip locked
  )
  returning r.*;
$$;

create or replace function public.claim_drip_enrollments(p_limit integer)
returns setof public.wa_drip_enrollments
language sql security definer set search_path = '' as $$
  update public.wa_drip_enrollments e
  set locked_until = now() + interval '3 minutes'
  where e.id in (
    select id from public.wa_drip_enrollments
    where status = 'active' and next_run_at <= now()
      and (locked_until is null or locked_until < now())
    order by next_run_at
    limit p_limit
    for update skip locked
  )
  returning e.*;
$$;

create or replace function public.claim_jobs(p_limit integer)
returns setof public.wa_jobs
language sql security definer set search_path = '' as $$
  update public.wa_jobs j
  set locked_until = now() + interval '3 minutes', attempts = j.attempts + 1
  where j.id in (
    select id from public.wa_jobs
    where done_at is null and run_at <= now() and attempts < 5
      and (locked_until is null or locked_until < now())
    order by run_at
    limit p_limit
    for update skip locked
  )
  returning j.*;
$$;

revoke execute on function public.claim_campaign_recipients(uuid, integer) from public, anon, authenticated;
revoke execute on function public.claim_drip_enrollments(integer) from public, anon, authenticated;
revoke execute on function public.claim_jobs(integer) from public, anon, authenticated;

-- Realtime: the inbox shows handoffs as they happen (wa_conversations is already published).
