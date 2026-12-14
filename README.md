# NorthPay

NorthPay is a SoftPOS (Tap-to-Phone) and Bangla QR payment platform for Bangladeshi merchants. A merchant's Android phone becomes the terminal, and NorthPay settles the money to the merchant's bank account. It accepts:

- **Cards:** Visa, Mastercard, UnionPay and TakaPay (NPSB).
- **Wallets:** Apple Pay, Google Pay and Samsung Pay.
- **Bangla QR:** paid from bKash, Nagad or any bank app.

| Path | What | Stack |
|---|---|---|
| `android-app` | Merchant SoftPOS app: keypad, catalogue, tap to pay, PIN-on-Glass, Bangla QR, receipts, EN / বাংলা | Kotlin, Jetpack Compose, Hilt |
| `backend` | Payment API: device auth, risk, switch routing, sandbox issuer, clearing, settlement, double-entry ledger | Fastify, Prisma, PostgreSQL 16, Redis 7 |
| `merchant-portal` | Merchant dashboard and acquirer / admin console, hosted payment-link page | Next.js, Tailwind, Recharts |
| `packages/shared-types` | Enums, money and fee maths, PCI guards, state machine, API schemas | TypeScript, Zod |
| `docs` | [Architecture](docs/ARCHITECTURE.md) · [PCI MPoC integration guide](docs/MPOC_INTEGRATION_GUIDE.md) · [Bangladesh compliance checklist](docs/BD_COMPLIANCE_CHECKLIST.md) · [Spec audit](docs/SPEC_AUDIT.md) | |

Everything runs locally in **sandbox mode**: a simulated issuer and switch, a sandbox Play Integrity verifier and a mock EMV kernel. No real card or money is involved.

## 1. Prerequisites

- Node.js 22+ and pnpm 10 (`corepack enable`)
- Docker, for PostgreSQL and Redis. Without Docker, run local PostgreSQL 16 and Redis 7 with the same credentials as `docker-compose.yml`.
- For the Android app only: JDK 17 and the Android SDK (compile SDK 36), plus an emulator or an NFC phone.

## 2. Run everything locally

From the repository root:

```bash
pnpm install

# Backend config (sandbox values). Then put a real key in FIELD_ENCRYPTION_KEY:
cp .env.example backend/.env
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"   # paste into FIELD_ENCRYPTION_KEY

pnpm infra:up       # PostgreSQL 16 + Redis 7 (creates the northpay and northpay_test databases)
pnpm db:migrate     # apply migrations to the dev database
DATABASE_URL="postgresql://northpay:northpay@localhost:5432/northpay_test?schema=public" \
  pnpm --filter @northpay/backend db:deploy      # apply migrations to the test database
pnpm db:seed        # sandbox merchants, terminals, 14 days of activity on every rail
```

Then start the services, each in its own terminal:

```bash
pnpm --filter @northpay/backend dev           # API          http://localhost:4000
pnpm --filter @northpay/merchant-portal dev   # Portal       http://localhost:3000
```

Check the API is up:

```bash
curl http://localhost:4000/health   # {"status":"ok","db":true,"redis":true,"sandbox":true,"acquirer":"sandbox"}
```

### Sandbox accounts

| Who | Where | Login |
|---|---|---|
| Acquirer admin | Portal `/login?role=admin` | `admin@northpay.local` / `NorthPay#Sandbox1`, then code `123456` |
| Merchant (Dhaka Fresh Mart) | Portal `/login` | `+8801711000001` / `Merchant#Sandbox1`, then code `123456` |
| Phone activation | Android app | Activation code `DEMO2026`, OTP `123456` |

Portal sign-in has two steps:

- **Admins** enter a code from an authenticator app after the password. A new admin scans a QR code at first sign-in and gets 10 one-time recovery codes.
- **Merchants** enter a 6-digit code sent by SMS to their registered mobile.

In sandbox, the fixed code `123456` (`SANDBOX_FIXED_OTP`) is accepted for both. To try a real authenticator, add the seeded admin's sandbox key `NORTHPAYSANDBOXADMINXTOTPXSECRET` to the app as a time-based key. Production refuses to start with `SANDBOX_FIXED_OTP` set.

The portal pre-fills these credentials and the sandbox code. If the API isn't running, the portal falls back to built-in sample data and says so in the header.

## 3. End-to-end demo: authorisation → clearing → settlement

### 3a. Scripted, in one command

With the API running:

```bash
pnpm --filter @northpay/backend simulate
```

The script drives the API exactly as the phone does: it signs every request with a fresh device key and sends the same payload a certified kernel produces. It walks the full cycle:

| Step | What happens | You should see |
|---|---|---|
| 1–3 | Admin issues a terminal; the "phone" activates with OTP + Play Integrity + a hardware key | `terminal NP… ACTIVE` |
| 4 | Physical Visa ৳1,500 tap, under the ৳5,000 CVM limit | `CAPTURED 00 via VISA_NET … MDR ৳19.50 + VAT ৳2.93` |
| 5 | The same cryptogram sent again | `rejected 409 REPLAY_DETECTED` |
| 6 | Physical Mastercard ৳7,500: no PIN, then PIN-on-Glass | `FAILED 55 … CVM_REQUIRED`, then `CAPTURED 00` |
| 7 | Apple Pay, Google Pay, Samsung Pay above the limit with CDCVM | `CAPTURED 00 … [APPLE_PAY]` (no PIN) |
| 8 | TakaPay and UnionPay | `via NPSB` (0.90% domestic MDR), `via UNIONPAY_NET` |
| 9 | Bangla QR ৳1,800 paid from bKash, NPSB Transaction Status Inquiry | `TSI: PAID`, `incentive-eligible=true`, `settled immediately` |
| 10–12 | Partial refund, Bangla receipt, end-of-day batch close | receipt text in বাংলা |
| 13 | Clearing: interchange, scheme fee, acquirer margin and VAT per switch; QR incentive | one line per switch |
| 14 | T+1 settlement over BEFTN, then the ledger trial balance | `net ৳… [PAID BEFTN-SBX-…]`, `balanced=true` |

The velocity rule allows 5 taps per terminal per minute. If you run the script twice in a row, it waits for the next minute rather than tripping the fraud rule, and prints a line saying so.

### 3b. By hand: Android app + portal

1. **Phone.** Start an emulator, then from `android-app/`:
   ```bash
   ./gradlew :app:installDebug            # debug build talks to http://10.0.2.2:4000 (the host's API)
   # Real phone on the same Wi-Fi:
   ./gradlew :app:installDebug -Pnorthpay.apiBaseUrl=http://<your-computer-ip>:4000
   ```
   Open NorthPay and activate with code `DEMO2026` and OTP `123456`.
2. **Card and wallet taps.**
   - Enter an amount and tap **Charge**, then **Tap to Pay**.
   - The **Sandbox Dev Bar** on the tap screen simulates each card and wallet: Visa, Mastercard, TakaPay (NPSB), UnionPay, Apple Pay, Google Pay and Samsung Pay (CDCVM), Require PIN, Decline (51) and Read Error. You can hide it under **More**.
   - Above ৳5,000 a physical card shows the randomised PIN pad; a wallet goes straight to approval.
   - On a real NFC phone you can tap a physical card. The sandbox kernel only reads its AID to pick the scheme and never reads the card number.
3. **Bangla QR.**
   - Choose **Bangla QR** at checkout. The app polls NPSB TSI every 3 s.
   - To pay, press **Simulate customer payment (bKash)** on the QR screen (debug builds), or run:
     ```bash
     curl -X POST http://localhost:4000/v1/sandbox/qr/<reference>/pay \
       -H 'content-type: application/json' -d '{"payerInstitution":"bKash"}'
     ```
4. **Merchant view.** Sign in to `http://localhost:3000` as the merchant.
   - The sales appear under **Transactions**.
   - Open one for RRN, AID, switch, wallet, CVM and the Gross / MDR / VAT / Net split, plus Refund, Void and Resend.
5. **Clearing and settlement.** Switch to **Admin / Acquirer**.
   - **Clearing** shows the pipeline, the fee split per switch and the Bangla QR incentive tracker.
   - Press **Run Clearing Batch** for today's date.
   - Back in the merchant view, **Settlements** shows the BEFTN payout, with CSV and printable statements.
6. **Risk controls.** In **Admin → Terminal fleet**:
   - Press **Kill** on the phone and type the terminal ID to confirm.
   - The phone's next payment is refused.
   - Velocity alerts list terminals that hit decline 59.

### Sandbox issuer triggers

The sandbox acquirer decides by the last two poisha digits of the amount:

| Amount ends in | Result |
|---|---|
| `.05` / `.51` / `.54` / `.55` | Declined `05` do not honour / `51` insufficient funds / `54` expired card / `55` incorrect PIN |
| `.91` | Switch timeout → automatic reversal, sale FAILED |
| `.96` | Switch unavailable → FAILED |
| anything else | Approved `00` |

The spec's exact test amounts come first: ৳9,999.00 is declined `51` and ৳8,888.00 is declined `59`. More than 5 taps per minute on one terminal, or the same card for the same amount twice within 60 s, is declined `59`.

## 4. Tests and checks

```bash
pnpm typecheck && pnpm test                    # shared-types (78) + backend (150, against Postgres and Redis)
cd merchant-portal && pnpm lint && pnpm typecheck && pnpm build
cd android-app && ./gradlew :app:assembleDebug testDebugUnitTest
```

The Android build needs `ANDROID_HOME` pointing at your SDK.

## 5. Security model in one paragraph

All card handling sits behind one interface on the phone, `SoftPosKernelAdapter`. In production that is a PCI MPoC-certified SDK. Everything outside it sees only:

- a masked PAN (first 6 / last 4) and a token;
- the AID, TVR and CVM;
- a one-time cryptogram;
- an encrypted blob that NorthPay forwards unopened.

No full card number, Track 2, CVV or PIN is stored or logged anywhere: the phone, backend, portal, logs and database. Schemas, log redaction and database tests enforce this.

Each phone signs every request with a hardware-backed key and must pass Play Integrity. A phone can be killed remotely.

See [ARCHITECTURE.md](docs/ARCHITECTURE.md) for the diagrams, [MPOC_INTEGRATION_GUIDE.md](docs/MPOC_INTEGRATION_GUIDE.md) to go live with real cards, and [BD_COMPLIANCE_CHECKLIST.md](docs/BD_COMPLIANCE_CHECKLIST.md) for what is built and what is still open before launch.
