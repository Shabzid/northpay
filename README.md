# NorthPay

SoftPOS (Tap-to-Phone) + Bangla QR merchant acceptance platform for Bangladesh.

> Status: **Phase 2 — backend complete** (APIs, ledger, transaction engine, Bangla QR, sandbox acquirer, settlement). Android app, portal and full docs follow in Phases 3–5.

## Layout

| Path | What |
|---|---|
| `packages/shared-types` | Domain enums, Zod API contracts, BDT money/fee helpers, transaction state machine, PCI guards |
| `backend` | Fastify API, transaction engine, double-entry ledger, settlement, Bangla QR, sandbox acquirer, Prisma/PostgreSQL |
| `android-app` | Kotlin/Compose SoftPOS app (Phase 3) |
| `merchant-portal` | Next.js merchant & acquirer console (Phase 4) |
| `docs` | Architecture, MPoC integration guide, BD compliance checklist (Phase 5) |

## Quick start

```bash
pnpm install
cp .env.example backend/.env          # then set FIELD_ENCRYPTION_KEY (see comment in file)
pnpm infra:up                         # PostgreSQL 16 + Redis 7 (creates northpay + northpay_test DBs)
pnpm db:migrate                       # apply migrations to the dev DB
DATABASE_URL="postgresql://northpay:northpay@localhost:5432/northpay_test?schema=public" \
  pnpm --filter @northpay/backend db:deploy   # apply migrations to the test DB
pnpm db:seed                          # sandbox merchants, terminal NPT00001 (activation code DEMO2026)
pnpm typecheck && pnpm test          # 200 tests (unit + API integration against Postgres/Redis)

pnpm --filter @northpay/backend dev       # API on http://localhost:4000 (sandbox mode)
pnpm --filter @northpay/backend simulate  # in a 2nd shell: full tap-to-pay + Bangla QR + settlement run
```

`simulate` drives the running server exactly like the Android app would: an admin issues a terminal, the
"device" activates with OTP + a sandbox Play Integrity token + an EC P-256 key, signs every request, takes a
Visa tap, a Bangla QR payment from a simulated bKash payer, a refund, prints a Bangla receipt, closes the batch,
runs T+1 settlement and checks the ledger trial balance.

## Backend API (v1)

| Area | Endpoints |
|---|---|
| Public | `GET /health`, `POST /v1/auth/admin/login`, `POST /v1/auth/merchant/login`, `POST /v1/onboarding/merchants`, `POST /v1/terminals/activation/otp`, `POST /v1/terminals/activation`, `GET /v1/public/receipts/:token` |
| Terminal (device-signed) | `GET /v1/terminal/me`, `POST /v1/terminal/attestation/nonce`, `POST /v1/terminal/attestation`, `POST /v1/terminal/sales`, `GET /v1/terminal/transactions[/:id]`, `POST /v1/terminal/voids`, `POST /v1/terminal/refunds`, `GET /v1/terminal/batch`, `POST /v1/terminal/batch/close`, `GET\|POST /v1/terminal/transactions/:id/receipt` |
| Merchant portal | `/v1/merchant/me`, `/transactions`, `/voids`, `/refunds`, `/settlements`, `/stats/daily`, `/terminals`, `/disputes` |
| Admin / acquirer | `/v1/admin/overview`, `/merchants` (approve, reject, suspend, reinstate, MDR, issue terminal), `/terminals` (kill, suspend, resume), `/transactions`, `/settlements` (run, retry), `/ledger/trial-balance`, `/stats/daily`, `/disputes`, `/audit` |
| Sandbox only | `POST /v1/sandbox/qr/:reference/pay` (simulate a customer paying a Bangla QR) |

Terminal requests carry `Authorization: Bearer <terminal JWT>` plus `x-np-timestamp`, `x-np-nonce` and
`x-np-signature` (ECDSA P-256 over `METHOD\nPATH\nTIMESTAMP\nNONCE\nsha256(body)` with the device's Keystore key).

### Sandbox acquirer magic amounts (last two paisa digits)

| Amount ends in | Result |
|---|---|
| `.05` / `.51` / `.54` / `.55` | Declined `05` Do not honour / `51` Insufficient funds / `54` Expired card / `55` Incorrect PIN |
| `.91` | Switch timeout → automatic reversal, transaction FAILED |
| `.96` | Switch unavailable → FAILED |
| anything else | Approved `00` |

Above the merchant's contactless CVM limit (default ৳5,000) a card sale must carry `cvm: ONLINE_PIN` or `CDCVM`.

## Invariants enforced from day one

- **Money** is integer poisha (`BIGINT`), never float. Displayed with Bangladeshi grouping: `৳1,00,000.00`.
- **No PAN / Track 2 / CVV / PIN block / expiry** can be stored: no such columns exist (build-breaking test),
  `maskedPan` is format-checked in the DB, and API contracts reject raw card fields at any depth.
- **Double-entry ledger**: every journal must balance at commit (deferred constraint trigger); ledger, journal
  and audit tables are append-only.
- **Idempotency**: `(terminalId, idempotencyKey)` is unique, so a retried tap can never create a second charge;
  only the request that wins the insert contacts the switch (tested with 10 concurrent duplicates).
- **Device binding**: terminal JWTs are useless without the device's hardware-bound key; nonces are single use;
  kill-switch, merchant suspension and failed attestation take effect on the very next request.
