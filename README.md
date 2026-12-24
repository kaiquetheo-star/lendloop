# LendLoop

**Borrow what you need. Lend what you don't.** A neighborhood tool-lending board built with Next.js (App Router), Clerk, Convex, n8n and TypeScript.

## What it does

- **Public page:** read-only list of available tools (name and category only) and a sign-in button.
- **Members:** list a tool, request it for a date range, approve or decline requests, mark items returned, filter by category, and see *My listings*, *My requests* and *Incoming requests*.
- **Admins:** remove any listing, see all loans, mark a lender as *Trusted Lender*.
- **Automations:** a notification on every request or status change, and a daily overdue reminder that writes its result back.
- **Activity:** each loan shows recent automation events ("Reminder sent 2 days ago").

## Architecture

```mermaid
flowchart LR
  B[Browser] -- Clerk JWT --> C[(Convex)]
  B --> K[Clerk]
  C -- "signed webhook: loan event" --> N[n8n]
  N -- "signed GET overdue / POST claim / POST complete" --> C
  N --> M[Email / Slack / Discord or logged mock]
  N -- on failure --> E[Error workflow]
```

| Path | Content |
| --- | --- |
| `app/` | Pages and UI components |
| `convex/` | Schema, queries, mutations, HTTP endpoints, permission checks (`lib/auth.ts`), signing (`lib/signing.ts`) |
| `n8n/` | `docker-compose.yml`, import script and exported workflow JSON |
| `tests/` | Permission, loan-rule and signature tests |

## Local setup

Requirements: Node 20.19+, Docker with Compose, a free Clerk application.

1. **Install**
   ```sh
   npm install
   cp .env.example .env.local   # fill in the two Clerk keys
   ```
2. **Clerk:** create a JWT template named `convex` with these claims:
   ```json
   { "aud": "convex", "name": "{{user.full_name}}", "email": "{{user.primary_email_address}}" }
   ```
3. **Convex** (keep it running):
   ```sh
   npx convex dev
   ```
   On the first run it asks for the variable below; set it and it continues.
   ```sh
   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://your-instance.clerk.accounts.dev
   ```
4. **Shared secret and n8n**
   ```sh
   cp n8n/.env.example n8n/.env      # AUTOMATION_SECRET and N8N_ENCRYPTION_KEY: openssl rand -hex 32
   npx convex env set AUTOMATION_SECRET <same AUTOMATION_SECRET>
   npx convex env set N8N_WEBHOOK_URL http://127.0.0.1:5678/webhook/lendloop-loan
   ./n8n/import.sh                   # starts n8n, imports and publishes the 3 workflows
   ```
   With a **cloud** Convex deployment, set `CONVEX_SITE_URL` in `n8n/.env` to your `https://<name>.convex.site` address and expose the n8n webhook over HTTPS. On Linux the script also applies `docker-compose.linux.yml` (host networking).
5. **App**
   ```sh
   npm run dev                       # http://localhost:3000
   ```
6. **First admin:** sign in once, then
   ```sh
   npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
   ```

### Environment variables

| Where | Name | Purpose |
| --- | --- | --- |
| `.env.local` | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Clerk |
| `.env.local` | `NEXT_PUBLIC_CONVEX_URL` | Written by `convex dev` |
| Convex | `CLERK_JWT_ISSUER_DOMAIN` | Which tokens to trust |
| Convex | `AUTOMATION_SECRET`, `N8N_WEBHOOK_URL` | Signed calls to and from n8n |
| `n8n/.env` | `AUTOMATION_SECRET`, `N8N_ENCRYPTION_KEY` | Signature and n8n storage |
| `n8n/.env` | `NOTIFY_WEBHOOK_URL`, `ALERT_WEBHOOK_URL` | Optional Slack/Discord. Empty means a logged mock |

## Security and data minimization

- **Authorization lives in Convex.** Identity comes only from the verified JWT, never from a client argument. Every function checks role and ownership; the UI only hides buttons.
- **Admin role cannot be granted from the browser.** `users:setRole` is an internal function.
- **Public data is a separate query** that returns only tool name and category.
- **Signed both ways.** HMAC-SHA256 with a 5-minute window and constant-time comparison. Convex to n8n signs timestamp and body; n8n to Convex also signs method and path, so a signature cannot be moved to another endpoint.
- **Minimal payloads.** A notification carries one recipient (name, email), the tool name and the dates. No ids of other users, no description.
- **n8n does not keep successful execution data** for the two workflows that handle names and emails. Failed runs are kept for debugging.
- **No secrets in the repository** or in the exported workflows.
- **Local only:** n8n listens on `127.0.0.1`. Basic security headers are set in `next.config.ts`.
- `NODE_FUNCTION_ALLOW_BUILTIN=crypto` and env access in Code nodes are enabled so n8n can sign requests. Acceptable for a single-tenant instance; see below for production.

## Reliability

- **Retries:** Convex retries a failed notification after 10 s, 1 min, 5 min and 30 min, then marks it `failed`, which shows on the loan. n8n retries its HTTP calls.
- **No double sends:** a reminder is *claimed* in a transaction (10-minute lease) before sending, one per loan per day. Write-backs are idempotent. The webhook also remembers processed event ids.
- **No silent failures:** both main workflows point to an error workflow that records an alert and posts it to `ALERT_WEBHOOK_URL` when set.

## Checks

```sh
npm test            # 10 tests: permissions, loan rules, signatures
npm run typecheck
npm run lint
npm run build
```

Also verified by hand on a local setup: the member, owner and admin flows in the browser; unsigned requests rejected with 401; notification delivered after an n8n outage through retries; overdue reminders sent once when the workflow runs twice; error workflow triggered by an unreachable backend.

## What I would change for production

- Replace the in-process secret with per-direction keys, key ids for rotation, and a secrets manager. Move signing into a custom n8n node or small service so Code nodes no longer read env variables.
- Use a real email provider with delivery status, opt-out preferences and templates.
- Add rate limiting on the HTTP endpoints and on borrow requests.
- Paginate lists and the overdue query (capped at 200 today) and add indexes as data grows.
- Time zones per neighborhood (dates are UTC today).
- Retention policy for loans and automation events, and account deletion.
- Audit log for admin actions.
- Content Security Policy, pinned n8n image version, n8n behind SSO with backups and monitoring.
- End-to-end tests in CI.
