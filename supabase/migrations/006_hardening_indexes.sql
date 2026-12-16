-- ChatCraft AI: tighten function permissions and index foreign keys
-- (from the Supabase security and performance advisors).

-- Only signed-in users may create a workspace or run the RLS helpers.
-- Supabase grants EXECUTE to anon by default, so take it away explicitly.
revoke execute on function public.create_workspace(text) from public, anon;
revoke execute on function public.is_workspace_member(uuid) from public, anon;
revoke execute on function public.is_workspace_admin(uuid) from public, anon;
grant execute on function public.create_workspace(text) to authenticated;
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.is_workspace_admin(uuid) to authenticated;

-- Foreign keys without an index make deletes and joins scan whole tables.
create index if not exists wa_api_keys_workspace_fk_idx on public.wa_api_keys (workspace_id);
create index if not exists wa_booking_sessions_contact_fk_idx on public.wa_booking_sessions (contact_id);
create index if not exists wa_booking_sessions_service_fk_idx on public.wa_booking_sessions (service_id);
create index if not exists wa_bookings_contact_fk_idx on public.wa_bookings (contact_id);
create index if not exists wa_bookings_service_fk_idx on public.wa_bookings (service_id);
create index if not exists wa_campaign_recipients_contact_fk_idx on public.wa_campaign_recipients (contact_id);
create index if not exists wa_campaign_recipients_message_fk_idx on public.wa_campaign_recipients (message_id);
create index if not exists wa_campaign_recipients_workspace_fk_idx on public.wa_campaign_recipients (workspace_id);
create index if not exists wa_campaigns_created_by_fk_idx on public.wa_campaigns (created_by);
create index if not exists wa_chatbot_sessions_chatbot_fk_idx on public.wa_chatbot_sessions (chatbot_id);
create index if not exists wa_chatbot_sessions_contact_fk_idx on public.wa_chatbot_sessions (contact_id);
create index if not exists wa_chatbots_workspace_fk_idx on public.wa_chatbots (workspace_id);
create index if not exists wa_conversations_assigned_fk_idx on public.wa_conversations (assigned_to);
create index if not exists wa_conversations_contact_fk_idx on public.wa_conversations (contact_id);
create index if not exists wa_drip_enrollments_contact_fk_idx on public.wa_drip_enrollments (contact_id);
create index if not exists wa_drip_enrollments_workspace_fk_idx on public.wa_drip_enrollments (workspace_id);
create index if not exists wa_form_responses_contact_fk_idx on public.wa_form_responses (contact_id);
create index if not exists wa_forms_workspace_fk_idx on public.wa_forms (workspace_id);
create index if not exists wa_jobs_workspace_fk_idx on public.wa_jobs (workspace_id);
create index if not exists wa_messages_contact_fk_idx on public.wa_messages (contact_id);
create index if not exists wa_orders_created_by_fk_idx on public.wa_orders (created_by);
create index if not exists wa_services_workspace_fk_idx on public.wa_services (workspace_id);
create index if not exists workspace_invites_invited_by_fk_idx on public.workspace_invites (invited_by);
create index if not exists workspaces_owner_fk_idx on public.workspaces (owner_id);
