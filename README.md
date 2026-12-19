# ChatCraft AI

WhatsApp automation for growing businesses: a shared inbox, chatbots, keyword auto-replies and an API for tools like n8n, on the official WhatsApp Cloud API with each customer's own number.

Built with Next.js 16 (App Router), React 19, Tailwind CSS 4 and Supabase (Auth, Postgres, Row Level Security).

## What works today

### Phase 1

- **Accounts and workspaces.** Sign up, confirm by email, create a workspace. Members have a role: owner, admin or agent. Every table is scoped to a workspace with Row Level Security.
- **Connect a number.** Paste a phone number ID and a permanent system-user token. The app checks it with Meta and stores it encrypted.
- **Inbox.** Conversations, unread counts, delivery and read ticks. Free-form replies only inside the 24-hour window, and templates outside it.
- **Contacts.** Added automatically on the first message. Tags, status, opt-out.
- **Automations.** Opt-out and opt-in keywords, chatbot flows (buttons, questions, variables), keyword auto-replies and a default reply.
- **API keys.** `POST /api/whatsapp/messages` with `Authorization: Bearer cc_live_...` sends from n8n or any server, and the message shows in the inbox.
- **Webhook.** One endpoint for every workspace. Each delivery is routed by phone number ID, the signature check is mandatory, and Meta retries are deduplicated.

### Phase 2

- **Realtime inbox.** New messages, status ticks and chat changes arrive live through Supabase Realtime, with a slow poll as a fallback.
- **Assigning chats.** Every chat can have an owner. Queues for All, Mine and Unassigned, plus Open and Closed. Closing and reopening a chat.
- **Team.** Admins invite people by email and get a link to share. The link only works for that email, expires after 7 days, and can be cancelled. Roles can be changed, people removed, and anyone can leave. When someone leaves, their chats go back to Unassigned.
- **Templates.** "Sync from Meta" pulls every template for the WhatsApp Business Account, with its status, language and number of variables. The inbox has a template picker with a preview, so agents can start or restart a chat outside the 24-hour window.
- **Analytics.** Messages received and sent per day, delivery and read rates from Meta's status updates, median time to the first human reply, open and unassigned chats, new contacts, and which part of ChatCraft sent the messages. Ranges of 7, 30 or 90 days.

### Phase 3

- **Campaigns.** Send an approved template to every subscribed contact, or to contacts with certain tags. Variables can be personal (`{{name}}`, `{{first_name}}`, `{{attr.city}}`). Send now, schedule, pause, resume or cancel. A send queue keeps to the speed you set (messages per minute) and shows sent, delivered, read and failed for each campaign. Opted-out and blocked contacts are always left out.
- **Drip sequences.** A series of messages with delays of minutes to days, started when someone messages you for the first time, when a tag is added, or by a keyword. Template steps always send; text steps send only inside the 24-hour window. Each contact goes through a sequence once.
- **Per-minute scheduler.** `/api/cron/tick` sends due campaign batches, drip steps and chatbot wait steps, and starts scheduled campaigns. Two ticks that overlap never send the same message twice.
- **Chatbot builder.** Build chatbots on screen: messages, reply buttons with a path for each button, questions that save the answer (optionally on the contact), real conditions with yes and no paths, wait steps, hand to a person, and end. A preview shows the chat as the customer sees it.
- **AI replies.** Claude answers messages that no chatbot or keyword rule handled, from the business's own instructions and information. When it can't help, or the customer asks for a person, it hands the chat to the team: the chat is flagged "Needs you" in the inbox and AI stays quiet in it until someone resolves it or presses "Let AI reply again". A manual reply also pauses AI in that chat. Agents get a "Draft with AI" button in the inbox.

### Phase 4

- **Products and orders.** A product catalogue with prices in rupees, stock flags and SKUs. Orders are created from the dashboard for any contact; the server prices every line from the catalogue, so totals can't be tampered with. Order statuses go from pending to confirmed, shipped, delivered or cancelled, and the customer can be told on WhatsApp at each step.
- **Payment links.** Each workspace connects its own Razorpay account (keys are checked with Razorpay and stored encrypted). "Send payment link" creates a Razorpay payment link and sends it on WhatsApp: as text inside the 24-hour window, or through a template you pick outside it. When the customer pays, Razorpay's webhook marks the order paid and confirmed and thanks the customer.
- **WhatsApp forms.** Build a form of questions (text, number, email, choice) that runs inside the chat when a customer sends one of its keywords, or when you send it to a contact. Answers are checked, can be saved on the contact, can add tags and start a drip sequence, and export to CSV.
- **Appointment booking.** Services with a length and price, opening hours per weekday, a time zone, lead time and how many days ahead people can book. A customer who sends `book` (or your own keywords) picks a service, a day and a time in the chat, and confirms. Two bookings can never take the same slot. Reminders go out before each appointment. The dashboard has a calendar of upcoming bookings, manual bookings and cancellations.

## Roadmap

| Phase | Scope |
| --- | --- |
| 2 | Realtime inbox, assigning chats, team invites, Meta template sync, delivery-based analytics (done) |
| 3 | Campaigns with a send queue and rate limits, drip flows on a per-minute scheduler, visual chatbot builder, AI replies and handoff (done) |
| 4 | Commerce (catalogue, payment links, orders), WhatsApp forms, appointment booking (done) |
| 5 | Meta Embedded Signup, plans and billing, Instagram DMs, white label |

## Setup

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill it in. On Vercel, add the same names under Settings → Environment Variables (see below).
3. In the Supabase SQL editor, run the files in `supabase/migrations/` in order: `001_workspaces.sql`, `002_whatsapp.sql`, `003_phase2_team_realtime_analytics.sql`, `004_phase3_campaigns_drips_ai.sql`, `005_phase4_commerce_forms_bookings.sql`, `006_hardening_indexes.sql`. Or run `npx supabase db push`.
4. In Supabase → Authentication → URL Configuration, add `https://your-domain/auth/callback` to the redirect URLs.
5. In your Meta app, open WhatsApp → Configuration. Set the callback URL to `https://your-domain/api/whatsapp/webhook`, enter `WHATSAPP_VERIFY_TOKEN`, and subscribe to the `messages` field.
6. `npm run dev`, sign up, create a workspace, then connect your number on **Settings**.
7. To sync templates, add your WhatsApp Business Account ID on **Templates** (or when connecting), then press **Sync from Meta**. The token needs the `whatsapp_business_management` permission.
8. Realtime needs the `wa_messages` and `wa_conversations` tables in the `supabase_realtime` publication. Migration 003 adds them. Check under Database → Publications if the inbox doesn't show "Live".

## Environment variables

All names are plain, with no `NEXT_PUBLIC_` prefix. Set them in `.env.local` for local work, and in Vercel → Settings → Environment Variables for deploys (then redeploy).

| Name | Where to find it | Notes |
| --- | --- | --- |
| `SUPABASE_URL` | Supabase → Project Settings → API → Project URL | Required |
| `SUPABASE_ANON_KEY` | Supabase → Project Settings → API → `anon` public key | Required |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API → `service_role` key | Required, secret, server only |
| `APP_URL` | Your site address, e.g. `https://your-domain` | Optional; used for webhook and invite links |
| `META_APP_SECRET` | Meta app → Settings → Basic | Required for the webhook |
| `WHATSAPP_VERIFY_TOKEN` | Any long random string | Required for the webhook |
| `ENCRYPTION_KEY` | `openssl rand -hex 32` | Required |
| `CRON_SECRET` | Any long random string | Required for the scheduler |
| `ANTHROPIC_API_KEY` | console.anthropic.com → API keys | Optional, for AI replies |
| `ANTHROPIC_MODEL` | | Optional |

The browser needs the Supabase URL and anon key, so `next.config.ts` copies just those two into the page bundle when the app is built. Both are public by design, and Row Level Security protects the data. Every other variable stays on the server. Because they are copied at build time, redeploy after changing them. The old `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `NEXT_PUBLIC_APP_URL` names still work as a fallback.

## Scheduler

Campaigns, drip sequences and chatbot wait steps need `/api/cron/tick` to be called every minute with `Authorization: Bearer <CRON_SECRET>`.

- **Vercel Pro:** add a `vercel.json` with `{"crons": [{"path": "/api/cron/tick", "schedule": "* * * * *"}]}`. Vercel sends the `CRON_SECRET` header itself. (Vercel Hobby only allows daily cron jobs.)
- **Supabase (any plan):** enable the `pg_cron` and `pg_net` extensions, then run:

```sql
select cron.schedule('chatcraft-tick', '* * * * *', $$
  select net.http_post(
    url := 'https://your-domain/api/cron/tick',
    headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET')
  );
$$);
```

- **Anything else:** any service that can call a URL every minute (cron-job.org, GitHub Actions, a server's crontab) works with the same header.

## Payments (Razorpay)

Each business connects its own Razorpay account, so money goes straight to them.

1. In the Razorpay Dashboard → Account & Settings → API Keys, generate a key ID and secret (test mode keys work for trying it out).
2. In ChatCraft, open **Orders → Payments**, paste the key ID and secret, and copy the webhook URL shown there (`https://your-domain/api/payments/razorpay/<workspace-id>`).
3. In the Razorpay Dashboard → Webhooks, add that URL, choose a webhook secret, and tick the `payment_link.paid` event. Paste the same secret back into ChatCraft.
4. To send links outside the 24-hour window, get a WhatsApp template approved whose variables carry the link, for example "Hi {{1}}, pay {{2}} for order {{3}} here: {{4}}", and map its variables to `{{name}}`, `{{amount}}`, `{{order}}` and `{{link}}`.

`ENCRYPTION_KEY` must be set, because the Razorpay secrets are stored encrypted with it.

## Booking reminders

Reminders are sent by the scheduler (see above). Inside the 24-hour window they go as a text message. Outside it, WhatsApp only allows templates, so pick an approved reminder template under **Bookings → Hours & settings**. Its variables are filled in this order: {{1}} first name, {{2}} service, {{3}} date, {{4}} time (a template may use fewer).

## AI replies

Set `ANTHROPIC_API_KEY` on the server (from console.anthropic.com → API keys). Replies use Claude Opus 5.5 (`claude-opus-5-5`) at low effort, which keeps answers quick and cheap; set `ANTHROPIC_MODEL` to use another model. If the model declines a message for safety reasons, the request automatically retries on Anthropic's default fallback model (server-side fallbacks). Then turn on **Automations → AI replies** and write the business's instructions and information there.

## Sending from n8n

```http
POST /api/whatsapp/messages
Authorization: Bearer cc_live_...
Content-Type: application/json

{"phone": "919812345678", "text": "Hello"}
```

Outside the 24-hour window, send a template instead: `{"phone": "...", "template": {"name": "order_update", "language": "en_US", "params": ["#1042"]}}`. A key only works for the workspace that created it.

## How an inbound message is handled

1. The signature is verified and the workspace is found from the phone number ID.
2. The message is saved once, keyed by its WhatsApp message ID.
3. Opt-out keywords (`stop`, `unsubscribe` by default) unsubscribe the contact. `start` resubscribes them.
4. A new contact or a keyword can start drip sequences (they send in the background).
5. A booking or form that is in progress continues. Otherwise a form keyword starts a form, or a booking keyword starts a booking.
6. An active chatbot session continues, or a chatbot whose trigger keyword matches starts.
7. Otherwise, the first matching keyword auto-reply answers.
8. Otherwise, if AI replies are on and not paused in this chat, Claude answers or hands the chat to a person.
9. Otherwise, the default rule answers (unless the chat is waiting for a person).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | Route types and TypeScript |
