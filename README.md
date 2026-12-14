# NorthPay

SoftPOS (Tap-to-Phone) + Bangla QR merchant acceptance platform for Bangladesh.

> Status: **Phase 1 — foundation** (monorepo, infra, shared types, data model). Full run guide lands in Phase 5.

## Layout

| Path | What |
|---|---|
| `packages/shared-types` | Domain enums, Zod API contracts, BDT money/fee helpers, transaction state machine, PCI guards |
| `backend` | Prisma schema + migrations (PostgreSQL), seed data, integrity tests. APIs arrive in Phase 2 |
| `android-app` | Kotlin/Compose SoftPOS app (Phase 3) |
| `merchant-portal` | Next.js merchant & acquirer console (Phase 4) |
| `docs` | Architecture, MPoC integration guide, BD compliance checklist (Phase 5) |

## Quick start (Phase 1)

```bash
pnpm install
cp .env.example backend/.env          # then set FIELD_ENCRYPTION_KEY (see comment in file)
pnpm infra:up                         # PostgreSQL 16 + Redis 7 (creates northpay + northpay_test DBs)
pnpm db:migrate                       # apply migrations to the dev DB
DATABASE_URL="postgresql://northpay:northpay@localhost:5432/northpay_test?schema=public" \
  pnpm --filter @northpay/backend db:deploy   # apply migrations to the test DB
pnpm db:seed                          # sandbox merchants, terminal NPT00001 (activation code DEMO2026)
pnpm typecheck && pnpm test
```

## Invariants enforced from day one

- **Money** is integer poisha (`BIGINT`), never float. Displayed with Bangladeshi grouping: `৳1,00,000.00`.
- **No PAN / Track 2 / CVV / PIN block / expiry** can be stored: no such columns exist (build-breaking test),
  `maskedPan` is format-checked in the DB, and API contracts reject raw card fields at any depth.
- **Double-entry ledger**: every journal must balance at commit (deferred constraint trigger); ledger, journal
  and audit tables are append-only.
- **Idempotency**: `(terminalId, idempotencyKey)` is unique, so a retried tap can never create a second charge.
