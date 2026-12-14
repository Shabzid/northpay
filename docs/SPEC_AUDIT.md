# NorthPay — audit against the master prompt

This compares the repo (Phases 1–3 as built) with the uploaded master prompt
(`Northpay_Softpos_Claude_Code_Prompt_1.md`). Each row is one of:

- **Met**: already implemented and tested.
- **Gap → fixed**: missing, implemented in this round.
- **Different by design**: the behaviour the spec asks for is there, but named or shaped differently.
  The reason is given. Nothing in this group is a missing feature.

## 1. Payment rails and wallets

| Requirement | Status |
| :--- | :--- |
| Visa / Mastercard / UnionPay / TakaPay contactless, AID-prefix detection | Met (`core/nfc/emv/KnownAids`, `ApplicationSelector`) |
| Apple Pay / Google Pay / Samsung Pay with CDCVM (no PIN prompt above the CVM limit) | Met (mock kernel; test cards for each wallet) |
| PIN-on-Glass above the CVM limit for physical cards (randomized 3×4) | Met |
| Switch routing recorded per transaction (`VISA_NET`, `MASTERCARD_BANKNET`, `UNIONPAY_NET`, `NPSB`, `CASH_LOCAL`) | **Gap → fixed**: `switchRail` column + router |
| TakaPay domestic fee profile (MDR 0.90%, interchange 0.50%, scheme fee 0.05%) | **Gap → fixed**: `takapayMdrBps` + fee profiles |
| NPSB Transaction Status Inquiry endpoint (`PENDING / PAID / EXPIRED / DISPUTED`) | **Gap → fixed** (the switch adapter had TSI; there was no API for it) |
| Bangla QR incentive flag for amounts ≤ ৳2,000 (0.10% acquirer / 0.20% issuer) | **Gap → fixed**: flag + admin tracker |
| Bangla QR immediate settlement, zero IRF | Met |
| Cash and Payment Link as payment methods | **Gap → fixed**: cash was device-only and Payment Link was shown as "Not connected". Both now go through the backend. |

## 2. Security and compliance

| Requirement | Status |
| :--- | :--- |
| Never store PAN / Track 2 / CVV / PIN | Met (schema test fails the build on forbidden columns; `CardDataGuard` on device) |
| Idempotency-Key deduplication | Met (concurrency-tested) |
| Replay rejection on duplicate `arqcNonce` | **Gap → fixed**: unique `arqcNonce`; the kernel sends the unpredictable number |
| Redis velocity rules (> 5 taps/min per terminal; same amount + token within 60 s) → decline `59` | **Gap → fixed** |
| Killed terminal rejected immediately; attestation must be fresh `PASS` | Met |
| Device integrity (root / Magisk / Frida / bootloader / debugger / emulator), `FLAG_SECURE`, tapjacking, TLS pinning | Met. A debug-build warning banner on the tender screen is **Gap → fixed**. |
| Tap timeout 30 s, duplicate-tap cooldown | Timeout was 60 s → **fixed** to 30 s. Cooldown: met. |

## 3. Sandbox issuer

| Trigger | Status |
| :--- | :--- |
| `৳9,999.00` → `51` | **Gap → fixed** |
| `৳8,888.00` → `59` Suspected fraud | **Gap → fixed** (`59` added) |
| Physical card above CVM limit with `NO_CVM` → `55` | Was a 422 error with no transaction recorded → **fixed**: now a recorded decline with `55` |
| CDCVM / PIN-on-Glass above limit → `00` | Met |
| Existing paisa-suffix triggers (`.05 .51 .54 .55 .91 .96`) | Kept, alongside the spec triggers |

## 4. Clearing, ledger and settlement

| Requirement | Status |
| :--- | :--- |
| Balanced double-entry ledger (DB-enforced) | Met |
| Fee math: MDR, 15% VAT on MDR, net = gross − MDR − VAT | Met |
| Interchange and scheme-fee split carved out of MDR, posted to the ledger | **Gap → fixed** (`INTERCHANGE_PAYABLE`, `SCHEME_FEE_PAYABLE`; MDR income is net of both) |
| Card T+1 batch, admin "run clearing" | Met (`/v1/admin/settlements/run`); `/v1/admin/clearing/run` alias and clearing summary **added** |
| Settlement statement CSV | **Gap → fixed** |

## 5. Backend modules

| Requirement | Status |
| :--- | :--- |
| Catalog (items, categories, synced to Android Library and portal) | **Gap → fixed**: `CatalogItem` model, merchant + terminal APIs, Android sync |
| Disputes: card chargeback vs Bangla QR NPSB, SLA due date | Met for SLA (`respondBy`); rail now **exposed** |
| eKYC states incl. "Request Info" | **Gap → fixed**: `INFO_REQUESTED` |
| Merchant dashboard (KPIs, volume series, payment and wallet mix) | **Gap → fixed** |
| Merchant "Pair New Phone" (OTP / activation code) | **Gap → fixed** (only admins could issue codes) |
| Admin fleet: attestation monitor, velocity alerts, kill-switch | Kill-switch met; velocity alerts **added** |
| Seed covering all 8 rails and wallets | **Gap → fixed** |

## 6. Android

| Requirement | Status |
| :--- | :--- |
| Square POS screens (checkout, cart, tender, tap takeover, QR, receipt, transactions, items, more) | Met (Phase 3) |
| Sandbox Dev Bar: Visa, Mastercard, TakaPay, UnionPay, Apple Pay, Google Pay, Samsung Pay, Require PIN, Decline, Read Error | Had Approve / PIN / Decline / Read Error → **fixed** |
| Tender badges include Samsung Pay | Already met (Phase 3) |
| Transactions filter chips: All, Visa, Mastercard, TakaPay, UnionPay, Wallets, Bangla QR, Cash | Had All / Tap / QR / Cash / Refunds → **fixed** (Refunds kept) |
| Receipt labels like `TakaPay (NPSB) •••• 1029` | **Gap → fixed** |
| Business modes change the checkout | Saved but not applied → **fixed** |
| Live NPSB TSI pill on the QR screen | **Gap → fixed** (polls `/tsi` every 3 s; shows status and check time; ≤ ৳2,000 incentive hint) |
| Tap timeout 30 s; ARQC + unpredictable number sent for replay protection | Timeout was longer; cryptogram not sent → **fixed** |
| Payment Link tender (share URL, wait for NPSB) | Shown as "not connected" → **fixed** (creates link, share sheet, TSI polling, records payment) |
| Cash sales and cash refunds reach the backend (portal totals) | Device-only → **fixed** (`BackOfficeSync`, idempotent on the local cash id; history de-duplicates) |
| Item library shared with the portal | Device-only → **fixed** (push dirty items, tombstoned deletes, pull portal edits) |
| Integrity warning on the tender screen (debug / emulator) | **Gap → fixed** (WARN banner; BLOCK still enforced on Tap and by the backend) |

## 7. Different by design (deliberately unchanged)

| Spec | Repo | Why |
| :--- | :--- | :--- |
| Routes under `/api/v1/...` (e.g. `/payments/authorize`) | `/v1/terminal/*`, `/v1/merchant/*`, `/v1/admin/*` | Split by caller, so every terminal call is device-signed and scoped by guards. The same operations exist. Renaming would only churn the Android contract. |
| `TxStatus` incl. `DECLINED`, `CLEARING`, `SETTLED` | `TxnState` + `settlementId` + `responseCode` | `DECLINED` = `FAILED` with a non-`00` code; Clearing / Settled are derived from the settlement link, so a status can never disagree with the payout record. UI and portal show the spec's lifecycle pills. |
| `AttestationStatus` `VERIFIED / WARNING / REVOKED` | `PASS / FAIL / UNKNOWN` + the device's own WARN verdict | Server-side verdict is binary. Warnings are a device policy (debug builds). |
| `tokenRef` | `panToken` (HMAC of PAN) | Same role (refund matching, velocity). |
| `SoftPosKernelAdapter` as `Flow<TapEvent>` + `submitEncryptedPin` + `cancelSession` | `suspend readCard(request, onEvent)`; cancellation = cancel the coroutine; PIN goes through the kernel's own pad | Matches how certified MPoC SDKs run PIN entry inside their own boundary: the app never sees a PIN block. |
| NID stored hashed | Encrypted (AES-256-GCM) + last 4 | KYC retention requires the acquirer to recover the NID. A hash can't be recovered. |
| Android: Retrofit + Room | OkHttp + kotlinx.serialization; JSON file stores | No Room-specific feature is needed for the catalogue, cash queue or settings. Swapping is possible later and doesn't change behaviour. |
| Package layout `core/emv`, `feature/taptopay` … | `core/nfc` (contains `emv/`), `feature/pos` … | Same separation, different module names. |

## Where each backend fix lives

| Fix | Code | Test |
|---|---|---|
| `switchRail`, `paymentMethod`, `arqcNonce`, interchange / scheme columns, incentive flag, `CASH` rail, `INFO_REQUESTED`, `CatalogItem`, dispute rail | `backend/prisma/migrations/20261214120000_spec_rails_catalog` | `api-spec.test.ts` |
| Routing by AID / BIN, wallet keeps its card network | `switchRailFor` in `packages/shared-types/src/enums.ts` | "switch routing and clearing fees" |
| Fee profiles + clearing split, negative margin debits revenue | `computeClearing` in `shared-types/src/fees.ts`, `services/pricing.ts`, capture journal in `services/transactions.ts` | same |
| Spec issuer triggers 999900 → 51, 888800 → 59 | `acquirer/sandbox.ts` | "spec issuer triggers" |
| NO_CVM above limit → recorded decline 55 (was HTTP 422) | `contactlessSale` | `api-payments.test.ts` CVM test |
| Replay (`REPLAY_DETECTED`, 409) and velocity (59) | `contactlessSale`, `velocityBreach`, `KvStore.incrWindow` | "risk guards" |
| Cash: `POST /v1/terminal/cash-sales` | `createCashSale` | "cash" |
| Payment links: `POST /v1/terminal/payment-links`, `GET /v1/public/pay/:reference` | `createPaymentLink`, `routes/public.ts` | "payment links…" |
| TSI: `GET /v1/terminal/transactions/:id/tsi`; sandbox pay captures immediately | `routes/terminal.ts`, `routes/public.ts` | "Bangla QR, TSI…" |
| Merchant: `/dashboard`, `/transactions.csv`, `/settlements/statement.csv`, `/items`, `POST /terminals`, `/kyc/resubmit` | `routes/merchant.ts`, `services/analytics.ts`, `services/catalog.ts` | "merchant portal…" |
| Admin: `/merchants/:id/request-info`, MDR + TakaPay + CVM editing, `/clearing/run`, `/clearing/summary`, `/risk/velocity-alerts` | `routes/admin.ts` | same |
| Bangla QR GUID `bd.org.bb.npsb` | `config.ts` | "uses the NPSB GUID" |
| Seed: 14 days on all 8 rails + cash, catalog, every eKYC state, disputes, velocity alerts | `prisma/seed.ts`, `prisma/seed-activity.ts` | run `pnpm db:seed` |

Ledger account names differ from the spec's, by design (the chart predates it): `SCHEME_RECEIVABLE` = ISSUER_RECEIVABLE, `MERCHANT_PAYABLE:<mid>` = MERCHANT_PAYABLE, `MDR_FEE_INCOME` = ACQUIRER_MDR_REVENUE, `INTERCHANGE_PAYABLE` = INTERCHANGE_EXPENSE, `SCHEME_FEE_PAYABLE` = SCHEME_FEE_EXPENSE, `SETTLEMENT_BANK` = SETTLEMENT_BANK_OUTFLOW. The pass-through costs are booked as liabilities to the issuer and the network, which is what they are until net settlement.

## Phase 4: portal (§7)

| Requirement | Status |
|---|---|
| Next.js App Router, TypeScript, Tailwind, Lucide, Recharts, `components/ui` primitives | Done (`merchant-portal/`) |
| Shell: collapsible 240 px `#F6F6F6` sidebar, white workspace, `#E5E7EB` hairlines, `/` search, Today / 7D / 30D / Custom, EN \| বাংলা, role switcher | Done (`components/shell/app-shell.tsx`) |
| `formatBDT` → `৳ 1,25,000.00` | Done (`lib/format.ts`, BigInt-safe, Indian grouping, Bengali digits) |
| Merchant: dashboard, transactions + receipt drawer (Refund / Void / Resend), settlements (CSV + PDF), items, terminals (+ Pair New Phone OTP / QR) | Done |
| Admin: merchants eKYC + MDR / CVM, terminals (attestation, velocity, kill switch with confirmation), clearing (pipeline, run batch, fee split, QR incentive), disputes (SLA countdowns) | Done |
| `lib/api.ts` with sandbox fallback on all 8 rails | Done (`lib/api.ts`, `lib/seed.ts`) |
| `/pay/[reference]` hosted payment link with `qrcode.react` | Done |
| `npm run lint` and `npm run build` with zero TypeScript errors | Passing (lint, `tsc --noEmit` and `next build`) |

## Phase 5: documentation and end-to-end demo (§8)

| Requirement | Status |
|---|---|
| `docs/ARCHITECTURE.md` with 4-layer and lifecycle Mermaid diagrams | Done: layer diagram, state machine, tap and Bangla QR sequences, clearing flow (all diagrams render) |
| `docs/MPOC_INTEGRATION_GUIDE.md` | Done |
| `docs/BD_COMPLIANCE_CHECKLIST.md` | Done, with each item marked built, go-live config or open |
| Root `README.md` with exact commands to run everything and demo NFC cards + wallets and Bangla QR through authorisation → clearing → settlement | Done. `pnpm --filter @northpay/backend simulate` now covers Visa, Mastercard, UnionPay, TakaPay, Apple Pay, Google Pay and Samsung Pay, replay rejection, CVM limit vs PIN-on-Glass, Bangla QR with TSI and incentive, the clearing fee split, T+1 settlement and the ledger trial balance. |
| **Gap found while writing the MPoC guide:** the tap screen always used the in-app sandbox PIN pad, so a certified SDK's PIN component would have been bypassed | **Fixed**: `SoftPosKernelAdapter.pinEntry` / `captureOnlinePin`; the certified adapter routes PIN entry to the SDK; `KernelPolicy` refuses a release kernel that leaves PIN entry to the app (`KernelPolicyTest`) |

## Two-step sign-in for admin and merchant logins

Closes the open "MFA and lockout" item in [BD_COMPLIANCE_CHECKLIST.md](BD_COMPLIANCE_CHECKLIST.md) §7.

| Requirement | Status |
|---|---|
| Second factor for admin logins | Done: authenticator app (TOTP, RFC 6238: SHA-1, 6 digits, 30 s, ±1 step), mandatory. Forced enrolment at first sign-in (QR code and hand-entry key), then 10 one-time recovery codes, stored as hashes. The secret is AES-256-GCM encrypted at rest. |
| Second factor for merchant logins | Done: 6-digit SMS code to the registered mobile, 5-minute expiry, stored hashed, at most 3 sends a minute; a new code replaces the old one. |
| No session before the second factor | Done: the password step returns a 5-minute `mfa` token that the portal APIs refuse; the code step issues the session with `mfa: true`, and the guards refuse any session without it, so sessions issued before this change stop working. Each `mfa` token can be used once. |
| Brute-force limits and lockout | Done: 5 wrong codes per sign-in attempt; 10 wrong codes or 10 wrong passwords per account in 15 minutes → `429 LOGIN_LOCKED` for 15 minutes; unknown accounts never lock and give the same answer; a TOTP code cannot be reused. |
| Lost phone | Done: an `ACQUIRER_ADMIN` resets another admin's authenticator from **Admin users** in the portal (`POST /v1/admin/users/:id/mfa/reset`), never their own. |
| Audit | `ADMIN_LOGIN` and `MERCHANT_LOGIN` (with the factor used), `ADMIN_MFA_ENROLLED`, `ADMIN_MFA_RECOVERY_CODE_USED`, `ADMIN_MFA_RESET`, `LOGIN_LOCKED_PASSWORD`, `LOGIN_LOCKED_MFA`. |
| Sandbox | `SANDBOX_FIXED_OTP` is accepted as the code; the seeded admin is enrolled with the published key `NORTHPAYSANDBOXADMINXTOTPXSECRET`. `simulate`, the Android contract test and the test harness sign in through both steps. |

API:

| Endpoint | Body | Answer |
|---|---|---|
| `POST /v1/auth/admin/login` | `{email, password}` | `{mfaRequired, method: 'TOTP' \| 'TOTP_ENROLL', mfaToken, expiresInSeconds, secret?, otpauthUrl?}` |
| `POST /v1/auth/admin/mfa/verify` | `{mfaToken, code}` (6 digits or a recovery code) | `{token, user, recoveryCodes?, recoveryCodesRemaining?}` |
| `POST /v1/auth/merchant/login` | `{mobile, password}` | `{mfaRequired, method: 'SMS', mfaToken, expiresInSeconds, maskedMobile}` |
| `POST /v1/auth/merchant/mfa/verify` | `{mfaToken, code}` | `{token, user, merchant}` |
| `POST /v1/auth/merchant/mfa/resend` | `{mfaToken}` | `{maskedMobile, expiresInSeconds}` |
| `GET /v1/admin/users` | (ACQUIRER_ADMIN) | admins with `mfaEnrolled`, `recoveryCodesRemaining` |
| `POST /v1/admin/users/:id/mfa/reset` | (ACQUIRER_ADMIN, not self) | `{id, mfaEnrolled: false}` |

Tests: `backend/test/mfa.test.ts` (22 tests, including the RFC 6238 and RFC 4226 vectors; run without the sandbox fixed code so real TOTP is checked).

