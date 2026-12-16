-- ChatCraft AI: WhatsApp data (phase 1 foundation)
--
-- Every row belongs to a workspace (the tenant). Row Level Security lets
-- members read and write only their own workspace's rows. The webhook and the
-- API-key send endpoint use the service role and scope every query to the
-- workspace resolved from the WhatsApp phone number id or the API key.

-- Contacts -------------------------------------------------------------------
create table public.wa_contacts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  phone text not null check (phone ~ '^[0-9]{6,20}$'), -- wa_id: international digits only
  name text,
  email text,
  tags text[] not null default '{}',
  status text not null default 'lead' check (status in ('lead', 'active', 'customer', 'blocked')),
  opted_out boolean not null default false,
  attributes jsonb not null default '{}',
  last_inbound_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, phone)
);
create index wa_contacts_workspace_idx on public.wa_contacts (workspace_id, created_at desc);

-- Conversations (one per contact) ---------------------------------------------
create table public.wa_conversations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  contact_id uuid not null references public.wa_contacts(id) on delete cascade,
  status text not null default 'open' check (status in ('open', 'closed')),
  unread integer not null default 0,
  assigned_to uuid references auth.users(id) on delete set null,
  last_message_at timestamptz not null default now(),
  last_message_preview text not null default '',
  created_at timestamptz not null default now(),
  unique (workspace_id, contact_id)
);
create index wa_conversations_workspace_idx on public.wa_conversations (workspace_id, last_message_at desc);

-- Messages ---------------------------------------------------------------------
create table public.wa_messages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  conversation_id uuid not null references public.wa_conversations(id) on delete cascade,
  contact_id uuid not null references public.wa_contacts(id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  type text not null default 'text',
  body text not null default '',
  status text not null default 'queued' check (status in ('queued', 'sent', 'delivered', 'read', 'failed', 'received')),
  wamid text,
  via text check (via in ('manual', 'automation', 'chatbot', 'campaign', 'flow', 'api')),
  template_name text,
  error text,
  created_at timestamptz not null default now()
);
create unique index wa_messages_wamid_idx on public.wa_messages (workspace_id, wamid) where wamid is not null;
create index wa_messages_conversation_idx on public.wa_messages (conversation_id, created_at);

-- Message templates (synced from Meta in phase 2) ----------------------------------
create table public.wa_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  language text not null default 'en_US',
  category text not null default 'utility' check (category in ('marketing', 'utility', 'authentication')),
  status text not null default 'pending' check (status in ('approved', 'pending', 'rejected', 'paused', 'disabled')),
  body text not null default '',
  meta_template_id text,
  created_at timestamptz not null default now(),
  unique (workspace_id, name, language)
);

-- Keyword auto-replies -------------------------------------------------------------
create table public.wa_auto_replies (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  enabled boolean not null default true,
  trigger_type text not null default 'keyword' check (trigger_type in ('keyword', 'default')),
  keywords text[] not null default '{}',
  match_type text not null default 'contains' check (match_type in ('contains', 'exact', 'starts_with')),
  response_type text not null default 'text' check (response_type in ('text', 'template')),
  response_text text,
  response_template text,
  priority integer not null default 0,
  triggered_count integer not null default 0,
  created_at timestamptz not null default now()
);
create index wa_auto_replies_workspace_idx on public.wa_auto_replies (workspace_id, priority desc);

-- Chatbots (React Flow graph) and their per-contact sessions ------------------------
create table public.wa_chatbots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  enabled boolean not null default false,
  flow jsonb not null default '{"nodes": [], "edges": []}',
  triggered_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.wa_chatbot_sessions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  chatbot_id uuid not null references public.wa_chatbots(id) on delete cascade,
  contact_id uuid not null references public.wa_contacts(id) on delete cascade,
  current_node_id text,
  waiting_var text,
  collected jsonb not null default '{}',
  completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index wa_chatbot_sessions_active_idx
  on public.wa_chatbot_sessions (workspace_id, contact_id) where not completed;

-- Per-workspace settings -----------------------------------------------------------
create table public.wa_settings (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  auto_reply_enabled boolean not null default true,
  chatbots_enabled boolean not null default true,
  opt_out_keywords text[] not null default '{stop,unsubscribe}',
  opt_out_reply text not null default 'You have been unsubscribed. Reply START to subscribe again.',
  updated_at timestamptz not null default now()
);

-- API keys for n8n and other servers (only a SHA-256 hash is stored) ---------------
create table public.wa_api_keys (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  key_prefix text not null,
  key_hash text not null unique,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

-- Webhook audit log -----------------------------------------------------------------
create table public.wa_webhook_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  event text not null,
  summary text not null default '',
  status text not null default 'processed' check (status in ('processed', 'ignored', 'failed')),
  created_at timestamptz not null default now()
);
create index wa_webhook_events_workspace_idx on public.wa_webhook_events (workspace_id, created_at desc);

-- Connected WhatsApp number, one per workspace --------------------------------------
-- The access token is AES-encrypted by the app (ENCRYPTION_KEY). This table has
-- RLS on and no policies, so only the server (service role) can read it; the
-- dashboard sees a token-free summary through /api/whatsapp/account.
create table public.wa_accounts (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  phone_number_id text not null unique,
  waba_id text,
  display_phone_number text,
  verified_name text,
  access_token text not null,
  connection_type text not null default 'manual' check (connection_type in ('manual', 'embedded_signup')),
  token_expires_at timestamptz,
  status text not null default 'connected' check (status in ('connected', 'disconnected')),
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Row Level Security -----------------------------------------------------------------
alter table public.wa_contacts enable row level security;
alter table public.wa_conversations enable row level security;
alter table public.wa_messages enable row level security;
alter table public.wa_templates enable row level security;
alter table public.wa_auto_replies enable row level security;
alter table public.wa_chatbots enable row level security;
alter table public.wa_chatbot_sessions enable row level security;
alter table public.wa_settings enable row level security;
alter table public.wa_api_keys enable row level security;
alter table public.wa_webhook_events enable row level security;
alter table public.wa_accounts enable row level security;

do $$
declare t text;
begin
  foreach t in array array[
    'wa_contacts', 'wa_conversations', 'wa_messages', 'wa_templates',
    'wa_auto_replies', 'wa_chatbots', 'wa_chatbot_sessions', 'wa_settings'
  ] loop
    execute format(
      'create policy "Members manage %1$s" on public.%1$I for all
         using (public.is_workspace_member(workspace_id))
         with check (public.is_workspace_member(workspace_id))', t);
  end loop;
end $$;

-- API keys: admins can list them; create and revoke go through the server
-- (service role), so a revoked key can never be switched back on.
create policy "Admins view wa_api_keys" on public.wa_api_keys
  for select using (public.is_workspace_admin(workspace_id));

-- Webhook events: read-only for members; written by the service role.
create policy "Members view wa_webhook_events" on public.wa_webhook_events
  for select using (public.is_workspace_member(workspace_id));
