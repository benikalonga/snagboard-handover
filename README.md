# Snagboard

**Mobile-first, offline-first snagging and handover for construction projects.** Inspectors walk
finished flats room by room, often in basements and stairwells with no signal, and log each snag in a
few taps: room, trade, severity and a note. Trades mark snags fixed, inspectors accept or reject them
(rejections are counted as reopens), managers **hand over** units once they are ready, and each trade's
**retention** is released in two stages: at practical completion and at the end of the defects
liability period.

![stack](https://img.shields.io/badge/stack-TypeScript%20·%20React%20·%20Node.js%20·%20MariaDB-ea580c)
![pwa](https://img.shields.io/badge/PWA-mobile--first%20·%20offline-fde047)
![license](https://img.shields.io/badge/license-MIT-blue)

## Features

### Walk
* Pick the unit once, then tap the room, trade and severity: **critical (2 days)**, **major (7 days)**,
  **minor (14 days)** to fix. Snags raised after handover are logged as defects in the liability period.

### Snags
* Open / fixed / closed tabs with a trade filter, sorted by target date; overdue and reopened snags are
  flagged and each snag shows its history.
* Contractors **mark fixed**; inspectors **accept** or **reject with a reason**. The person who fixed a
  snag cannot verify it.

### Units
* Handover readiness per unit: no critical or major snag open and at most 3 minor ones.
* Trade scoreboard: open, awaiting verification, overdue and reopen rate.

### Retention
* Per trade package: contract value, retention (5 %) and releases. The **first half** is released when
  every unit is handed over, the **final half** after the 12-month defects liability period, and
  neither while that trade still has open snags.

### Reports (online)
* `GET /api/reports/trades`: open, awaiting, overdue and reopened snags per trade.

## Roles and scope

| Role | Can |
| --- | --- |
| `INSPECTOR` | raise snags, accept or reject fixes |
| `CONTRACTOR` | mark snags fixed |
| `MANAGER` | hand over units, release retention |

The device **sync scope** is the project code (`PRJ_01`). Units (`BLK_A-101`), subcontractors
(`SUB_PAINT_01`) and staff are codes: **no buyer names, contact details or site addresses** are stored.

## Domain commands

| Command | Rules enforced server-side |
| --- | --- |
| `snag.raise` | `INSPECTOR`, unit in scope, room exists in the unit, target date from severity |
| `snag.fix` | `CONTRACTOR`, open snags only |
| `snag.verify` | `INSPECTOR`, fixed snags only, not the fixer, rejection needs a reason and reopens |
| `unit.handover` | `MANAGER`, readiness rule, not in the future, once |
| `retention.release` | `MANAGER`, stage order, all units handed over, DLP ended, no open snags for the trade |

## Data model (MariaDB)

| Table | Purpose |
| --- | --- |
| `units` | unit code, block, rooms, handover date |
| `snags` | room, trade, severity, target, status, reopen count and history (JSON) |
| `trade_packages` | trade, subcontractor code, contract value, retention rate |
| `retention_releases` | released stage, amount, date and approver |
| `sync_mutations`, `sync_change_log` | exactly-once command log and the change feed devices pull |

## Architecture

```
apps/
  web/      React 18 + Vite PWA (TypeScript). Dexie (IndexedDB) holds every synced row and the outbox.
  server/   Node.js 20 + Express API (TypeScript). MariaDB through the official `mariadb` driver.
packages/
  shared/   Domain rules, validation schemas (zod) and money helpers used by both sides, with unit tests.
```

### Offline-first sync

1. **Every write is a command.** The app never edits server rows directly. It writes an optimistic
   local row (flagged *pending sync*) and appends a command with a client-generated `mutationId` to an
   IndexedDB **outbox**, in the same local transaction.
2. **Push.** When the device is online the outbox is sent in order to `POST /api/sync/push`. Each
   command runs in its own MariaDB transaction and is recorded in `sync_mutations`, so a replayed
   command returns its first result: commands are applied **exactly once**.
3. **Validate on the server.** Business rules are enforced against authoritative data. A broken rule
   rejects the command; the device shows it under *Sync issues* where it can be retried or discarded
   (discarding also removes the optimistic row).
4. **Pull.** Applied commands append row snapshots to `sync_change_log`. Devices pull them incrementally
   by sequence number (`GET /api/sync/pull?since=`), filtered by the device's **sync scope**.
5. **Background loop.** Sync runs on start, when the network returns, when the app becomes visible and
   every 15 seconds, with exponential back-off on failure. The service worker caches the app shell only;
   API data never goes through the HTTP cache.

Reports marked *online* in the app are computed by the server and need a connection; every other
screen reads IndexedDB and works offline.

## Getting started

Requirements: **Node.js 20.11+** and **MariaDB 10.6+** running locally or on your network. No Docker needed.

```bash
npm install
cp apps/server/.env.example apps/server/.env   # then replace every CAPITALISED placeholder
npm run db:migrate                              # creates the database and applies migrations/
npm run db:seed                                 # optional demo reference data (codes only)
npm run dev                                     # API on :4000, PWA on :5173 (proxied /api)
```

Open `http://localhost:5173`, then use **Settings** to choose the operator code, roles and sync scope
of this device. Install the app from the browser menu to use it as a standalone PWA.

| Script | What it does |
| --- | --- |
| `npm run dev` | API (tsx watch) and web (Vite) together |
| `npm run build` | Production build of the API (`apps/server/dist`) and the PWA (`apps/web/dist`) |
| `npm run typecheck` | Strict TypeScript check of every workspace |
| `npm test` | Unit tests of the shared domain rules (Vitest) |
| `npm run db:migrate` / `db:seed` | Apply SQL migrations / load demo reference data |

## Configuration

All configuration lives in `apps/server/.env` (see `.env.example`). Every value in the example is a
`CAPITALISED_PLACEHOLDER`; nothing real is committed.

| Variable | Meaning |
| --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | MariaDB connection |
| `CORS_ORIGIN` | Comma separated list of allowed browser origins |
| `ORG_NAME`, `ORG_CONTACT` | Placeholders printed on documents |

## Security and privacy

* **No personal data.** People, sites and counterparties are identified by opaque codes
  (`USER_001`, `SITE_001`…). Names, addresses, phone numbers and e-mails are deliberately not modelled;
  labels in the seed are `CAPITALISED_PLACEHOLDERS`.
* **No passwords or API keys.** The API expects an identity-aware proxy (OIDC, mTLS…) in front of it
  that injects verified `X-Actor-Id`, `X-Actor-Roles` and `X-Sync-Scope` headers. The headers set by the
  Settings screen are for local development only. Never expose the API directly.
* Every command is validated with zod and by server-side rules, runs in a transaction, and is
  audit-logged with actor, device and result in `sync_mutations`.

## License

[MIT](LICENSE): free to use, modify and distribute.
