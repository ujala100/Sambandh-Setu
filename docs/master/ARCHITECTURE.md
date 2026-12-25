# Architecture

## Today

```
Browser / Android / iOS (one Expo codebase: React Native + react-native-web, React Navigation)
        │  HTTPS, JSON, bearer JWT
        ▼
Express 5 API (backend/backend) ── one deployable: Vercel Function (api/index.js) or Node server (server.js, Render)
        │  db/index.js adapter: prepare(sql).get/all/run, transaction()
        ▼
Postgres (production)  |  SQLite node:sqlite (development, tests, ephemeral previews)
Side services: Setu Guide (Python, setu_ai) over HTTP; email (Brevo adapter today, GoDaddy SMTP planned)
```

- Stateless API: sessions are JWTs checked against `users.token_version`; no in-memory session state. Scheduled work runs as Vercel Cron routes (`/api/cron/*`) protected by `CRON_SECRET`.
- Realtime: Server-Sent Events with a polling fallback (`services/realtime.js`, `/realtime/stream`, `/realtime/poll`).
- Access control: dating routes need `requireAuth` + `requireMember` (confirmed email when codes are on, onboarding done, 18+). Team console uses permission-based roles (`services/rbac.js`); every staff action is written to `admin_audit`. Careers uses its own accounts and token audience.
- Feature flags (`services/features.js`) switch areas on and off live, with per-role and percentage rollout.
- Functions run in Mumbai (`regions: ["bom1"]` in vercel.json), next to the production database (Supabase, Mumbai).
- Web layout: `useLayout()` gives `wide` (the desktop design: top bar, side navigation, side panels) from 1024 CSS pixels, and also when a phone shows the "desktop site" (a page about 980 wide). `src/web/viewport.ts`, imported first by `index.ts`, makes react-native-web report the page's layout size in that mode (it otherwise reports the device's width). The side navigation starts narrow below 1200 pixels; screens with a side panel (`Screen` `aside`) share any shortfall between the panel and the main column.
- Accounts from the Render API (`services/legacyImport.js`): with LEGACY_API_URL set, a sign-in or sign-up for an email unknown here asks the old API to check the password; if it agrees, the account moves under the same id, and what two members share is added once both have moved (`legacy_imports`). See SECURITY_REVIEW S-10.

## Domains (module boundaries)

Each domain owns its tables, service module and routes, so a heavy domain can later move to its own deployable without touching the others.

| Domain | Code | Tables |
|---|---|---|
| Identity and auth | controllers/authController, services/otpService, loginAttempts, trustedDevices | users, otps, login_failures (+ W0.3 mfa_factors, recovery codes; W0.5a trusted_devices, email_links, email_send_counts) |
| Profiles and discovery | meController, peopleController, recommender | profiles, photos, bookmarks, skips, rec_events |
| Connections, journey, chat | connectionController, chatController, journey | connection_requests, connections, chats, messages, reflection_answers |
| Trust and safety | safetyController, moderationController, safety | reports, blocks, appeals, moderation_actions, safety_signals |
| Verification | verificationController, retention | verifications |
| Membership (W0.2) | services/membership, routes/membership | memberships, membership_orders, payment_events |
| Pen (W1) | services/pen/*, routes/pen | pen_* tables |
| Careers and hiring | services/hiring/*, routes/careers, routes/hiring | careers_*, hiring_*, job_* |
| Admin and platform | adminController, features, rbac | roles, feature_flags, app_config, admin_audit |

## Pen design (W1)

- Publications have a 24-hex id (same generator as the rest of the schema), a URL slug derived from the title, and the canonical URL `/pen/p/<id>-<slug>`; the id alone resolves, so renamed titles never break links.
- Audience per publication: only me, selected people, close circle, mutual connections, mutual matches, verified members, registered members, public, public + indexable. Checked on the server for every read path (feed, publication, author page, sitemap, RSS, featured-on-profile).
- Creator identity is separate from the dating profile: a Pen profile has its own handle, display name (pen name allowed) and bio. Nothing from the dating profile (age, location, preferences, photos, intent) appears on public Pen pages.
- Feed: fan-out-on-read with cursor pagination (`published_at`, `id`) over indexed queries; personalisation ranks a bounded candidate window. The hybrid path (fan-out-on-write for ordinary creators, read-time merge for highly followed ones) is the documented next step when measurements justify it.
- Public pages (/pen, /pen/p/…, /pen/@handle, /pen/topics/…) are server-rendered HTML by the API (vercel.json sends those paths to the function), readable without JavaScript and by link previews. For a signed-in member, `/pen-boot.js` (frontend/public) loads the app over the same address; visitors keep the light page unless they add `?app=1`. Only `public_indexed` publications with 80+ characters go into sitemaps and RSS.
- In the app, the reading screens (Pen home, publication, writer, topic) are registered for everyone; writing and your own lists only for finished member accounts. Navigation: desktop side nav entry, phone Home header entry, public header link; `pen` feature flag hides all of them.

## Scale path (summary; detail grows in W15)

Target: 1,000,000,000 simultaneously connected users. One request per user every 30 s is ≈33.3 million requests per second before background work. Nothing in today's stack is claimed to approach this; see CAPACITY_VALIDATION.md for measured values.

1. Now: stateless API, bounded pools, indexed queries with cursor pagination, idempotency keys on payments, CDN for static assets.
2. Next (measured need): managed Postgres with read replicas and a pooler; object storage + CDN for media with direct uploads; a queue for fan-out, notifications and media processing (transactional outbox from Postgres); Redis-class cache for hot reads and rate limits.
3. Later: regional deployments with global traffic routing; social graph, feed and messaging extracted into services with partitioned storage keyed by user id; dedicated realtime gateways (WebSocket) with presence in an expiring store; search cluster; multi-region failover with defined RPO/RTO.
