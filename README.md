# ChatCraft AI

WhatsApp automation for growing businesses: a shared inbox, chatbots, keyword auto-replies and an API for tools like n8n, on the official WhatsApp Cloud API with each customer's own number.

Built with Next.js 16 (App Router), React 19, Tailwind CSS 4 and Supabase (Auth, Postgres, Row Level Security).

## What works today (phase 1)

- **Accounts and workspaces.** Sign up, confirm by email, create a workspace. Members have a role: owner, admin or agent. Every table is scoped to a workspace with Row Level Security.
- **Connect a number.** Paste a phone number ID and a permanent system-user token. The app checks it with Meta and stores it encrypted.
- **Inbox.** Conversations, unread counts, delivery and read ticks. Free-form replies only inside the 24-hour window, and templates outside it.
- **Contacts.** Added automatically on the first message. Tags, status, opt-out.
- **Automations.** Opt-out and opt-in keywords, chatbot flows (buttons, questions, variables), keyword auto-replies and a default reply.
- **API keys.** `POST /api/whatsapp/messages` with `Authorization: Bearer cc_live_...` sends from n8n or any server, and the message shows in the inbox.
- **Webhook.** One endpoint for every workspace. Each delivery is routed by phone number ID, the signature check is mandatory, and Meta retries are deduplicated.

## Roadmap

| Phase | Scope |
| --- | --- |
| 2 | Realtime inbox, assigning chats, team invites, Meta template sync, delivery-based analytics |
| 3 | Campaigns with a send queue and rate limits, drip flows on a per-minute scheduler, visual chatbot builder, AI replies and handoff |
| 4 | Commerce (catalogue, payment links, orders), WhatsApp forms, appointment booking |
| 5 | Meta Embedded Signup, plans and billing, Instagram DMs, white label |

## Setup

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill it in.
3. In the Supabase SQL editor, run `supabase/migrations/001_workspaces.sql`, then `002_whatsapp.sql`. Or run `npx supabase db push`.
4. In Supabase → Authentication → URL Configuration, add `https://your-domain/auth/callback` to the redirect URLs.
5. In your Meta app, open WhatsApp → Configuration. Set the callback URL to `https://your-domain/api/whatsapp/webhook`, enter `WHATSAPP_VERIFY_TOKEN`, and subscribe to the `messages` field.
6. `npm run dev`, sign up, create a workspace, then connect your number on **Settings**.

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
4. An active chatbot session continues, or a chatbot whose trigger keyword matches starts.
5. Otherwise, the first matching keyword auto-reply answers, then the default rule.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | Route types and TypeScript |
