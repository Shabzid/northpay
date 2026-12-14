<p align="center">
  <img src="branding/northpay-banner-wide.jpg" alt="NorthPay — Bangladesh's Next-Gen SoftPOS · Tap to Pay on Any NFC Smartphone" width="100%">
</p>

<h1 align="center">NorthPay</h1>

<p align="center"><strong>Tap. Pay. Done.</strong> — No POS Machine Needed.</p>

<p align="center">
  SoftPOS (Tap-to-Phone) + Bangla QR merchant acceptance for Bangladesh.<br>
  Any NFC Android phone becomes a payment terminal, with no extra hardware.
</p>

<p align="center">
  <img alt="Status: sandbox / pilot preparation" src="https://img.shields.io/badge/status-sandbox%20%2F%20pilot%20preparation-0b4fa8">
  <img alt="Tests: 250 passing" src="https://img.shields.io/badge/tests-250%20passing-2e7d32">
  <img alt="Licence model: sponsor bank" src="https://img.shields.io/badge/licence-sponsor--bank%20model-f5b800">
</p>

> **Status, plainly:** NorthPay is a complete **sandbox platform**. It processes no real
> money. There is **no live revenue, no live merchant and no signed bank partner yet**.
> Live payments are subject to Bangladesh Bank licensing and a licensed acquiring
> (sponsor) bank partner.

---

## In 90 seconds

| | |
|---|---|
| **Problem** | Most small merchants in Bangladesh still take cash only. A POS terminal costs about Tk 15,000–20,000 plus 1–2% MDR *(market observation [S6])*, and the country's ~161,000 POS terminals are ~87% urban *[S3]*. |
| **Why now** | Bangla QR becomes **mandatory for all merchant QR payments from 1 July 2026**, with instant settlement from 1 October 2026 *[S2]*. ~9.63 lakh merchants already accept Bangla QR *[S1]*. Merchant QR now runs on one national standard, and merchants are ready to add cards. |
| **Solution** | One app on the merchant's own phone: contactless cards and wallets (SoftPOS) **plus** Bangla QR **plus** payment links, with a merchant portal and a bank console. |
| **Built** | Phases 1–5 and two-step sign-in (MFA) are complete in sandbox: backend, Android app, portal, docs. **250 automated tests pass.** |
| **Model** | Launch under a sponsor bank's licence; revenue from an MDR share, a SaaS subscription and value-added services *(model, not revenue)*. |
| **Ask** | A sponsor bank for a **100-merchant, 90-day pilot**, and a raise of **Tk 1.5 / 3 / 6 crore** (scenarios, *TBD by founder*). |

Market sources are listed in [`docs/SOURCES.md`](docs/SOURCES.md).

## The problem

- **Cash-heavy small-business economy.** Neighbourhood shops, cafés, pharmacies and
  f-commerce sellers lose card and wallet sales every day.
- **Hardware is the barrier.** A POS terminal costs about Tk 15,000–20,000 to buy, or is
  rented, and comes with 1–2% MDR *(market observation [S6])*. A small merchant with a few
  card sales a day cannot justify it.
- **Acceptance is urban.** ~161,000 POS terminals in the country (September 2026), ~87% of
  them in urban areas *[S3]*, against ~262 million MFS accounts *[S4]*.
- **A deadline.** Bangla QR is mandatory for all merchant QR payments from 1 July 2026 *[S2]*. Merchants
  need one simple way to take QR, cards and wallets together.

## The solution

NorthPay turns the phone a merchant already owns into a terminal:

- **Tap to Pay (SoftPOS):** Visa, Mastercard, UnionPay, TakaPay and Amex contactless
  cards, plus Apple Pay, Google Pay and Samsung Pay, over NFC.
- **Bangla QR:** EMVCo merchant-presented QR, generated on the phone.
- **Payment links:** share a link and get paid remotely.
- **Merchant portal and bank console:** transactions, refunds, settlements, disputes,
  terminals, eKYC, pricing and clearing.

**Settlement model (as built in sandbox):** Bangla QR settles immediately; cards settle
**T+1**; merchants are paid to a bank account or an MFS wallet (bKash, Nagad, Rocket,
Upay, Tap). In production, the sponsor bank holds and settles the funds; NorthPay never
holds merchant money.

## Product status

| Phase | What it delivers | Stage |
|---|---|---|
| **1 — Foundation** | Shared types, money in integer poisha, MDR and 15% VAT fee engine, PCI guards (the data model cannot hold card data), 14-model Prisma schema with a double-entry ledger | ✅ Built · sandbox only |
| **2 — Backend** | Fastify APIs (`admin`, `merchant`, `terminal`, `public`), transaction engine, switch routing (VisaNet, Banknet, UnionPay, NPSB), ARQC replay protection, velocity checks, Bangla QR, clearing, T+1 settlement, payment links, disputes | ✅ Built · sandbox only |
| **3 — Android SoftPOS** | Kotlin/Compose app: checkout, tap to pay, PIN-on-Glass routed to the certified kernel, Bangla QR, receipts, history, items, onboarding, English and বাংলা | ✅ Built · sandbox kernel (MPoC SDK not yet integrated) |
| **4 — Portal** | Next.js merchant portal, acquirer console (eKYC, pricing, terminals, velocity alerts, clearing, disputes) and public `/pay/[reference]` page | ✅ Built · sandbox only |
| **5 — Docs and demo** | Architecture, MPoC integration guide, Bangladesh compliance checklist, spec audit, end-to-end demo | ✅ Done |
| **MFA** | Two-step sign-in: authenticator app (TOTP) for admins, SMS code for merchants; lockouts and audit log. Merged in PR #2 | ✅ Built · SMS gateway is sandbox |

**Tests (14 December 2026):** shared-types **78** and backend **172** — **250 passing**,
including integration tests on Postgres and Redis. The portal lint, typecheck and build
pass; the Android build and unit tests pass.

## Architecture

```mermaid
flowchart LR
    subgraph Channels
        APP["Android SoftPOS<br/>tap · Bangla QR"]
        PORTAL["Merchant portal<br/>+ acquirer console"]
        LINK["Public pay link<br/>/pay/[reference]"]
    end
    subgraph NorthPay platform
        API["Fastify API<br/>device-signed requests · MFA"]
        ENG["Transaction engine<br/>velocity · replay · fees"]
        RT["Switch routing"]
        LED["Double-entry ledger"]
        SET["Clearing & settlement"]
    end
    subgraph Rails via sponsor bank
        NPSB["NPSB / TakaPay"]
        INT["Visa · Mastercard · UnionPay"]
        QR["Bangla QR"]
    end
    APP --> API
    PORTAL --> API
    LINK --> API
    API --> ENG --> RT
    RT --> NPSB
    RT --> INT
    RT --> QR
    ENG --> LED --> SET
    SET -->|"QR immediate · cards T+1"| PAYOUT["Merchant bank account<br/>or MFS wallet"]
```

Full detail: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Security and compliance

- **No card data stored, by design.** Card reading sits behind the `SoftPosKernelAdapter`
  boundary; only a masked PAN, a token and the ARQC leave it. Schemas reject card-like
  fields and tests prove the database cannot hold PAN, Track 2, CVV or PIN.
- **Encryption:** AES-256-GCM field encryption (NID, account numbers), scrypt password
  hashing, HMAC PAN tokenisation.
- **Device trust:** Keystore-signed terminal requests, device binding, Play Integrity
  attestation and a remote kill switch.
- **Accounts:** two-step sign-in (MFA) for admins and merchants, lockouts, audit log.
- **Certification path:** PCI MPoC through a pre-certified SDK
  ([`docs/MPOC_INTEGRATION_GUIDE.md`](docs/MPOC_INTEGRATION_GUIDE.md)).
- **Regulatory path:** launch under a sponsor bank's licence with Bangladesh Bank
  approval; own licence pursued in parallel
  ([`docs/BD_COMPLIANCE_CHECKLIST.md`](docs/BD_COMPLIANCE_CHECKLIST.md),
  [`docs/SECURITY.md`](docs/SECURITY.md)).

## Market

| Figure | Value | Source |
|---|---|---|
| Bangla QR merchants | ~9.63 lakh (end-2025) | [S1] |
| Bangla QR volume | ~Tk 2,700 crore (2025) | [S1] |
| Bangla QR mandate | Mandatory from 1 July 2026; instant settlement from 1 October 2026 | [S2] |
| POS terminals | ~161,000 (September 2026), ~87% urban | [S3] |
| MFS accounts | ~262 million | [S4] |
| Pricing rules | NPSB MDR cap 1.15%; Bangla QR interchange 0% + BB incentive 0.10% / 0.20% on transactions ≤ Tk 2,000 | [S5] |
| POS cost to merchant | ~Tk 15,000–20,000 + 1–2% MDR | [S6] market observation |

**Beachhead:** Dhaka cafés, pharmacies, grocery and fashion shops, and f-commerce sellers,
then partner-bank SME networks. We do not publish a TAM figure until it can be sourced.

## Business model *(model — no revenue yet)*

1. **MDR share** with the sponsor bank on card transactions (Bangla QR carries 0%
   interchange; NorthPay earns there through SaaS and services).
2. **SaaS subscription** for merchants: portal, statements, multiple terminals, catalogue.
3. **Value-added services:** payment links, chain management and, later, bank-led
   working-capital referrals from settlement history.

Illustrative projections with every assumption shown: [`docs/FINANCIALS.md`](docs/FINANCIALS.md).

## Competition

SoftPOS already exists in Bangladesh (for example MTB MuthoPay, and UCB with Visa Accept),
next to bank POS terminals and bKash / Nagad merchant QR. NorthPay **does not claim to be
first**. It differentiates on **cards + Bangla QR in one app**, **SME distribution through
partner banks**, and **merchant experience** (portal, statements, links, বাংলা UI).
See [`docs/PITCH.md`](docs/PITCH.md#8-competition).

## Roadmap

18 months, by quarter, in [`docs/ROADMAP.md`](docs/ROADMAP.md):
sponsor-bank agreement → MPoC SDK integration → **100-merchant / 90-day pilot** →
Bangladesh Bank approval through the bank → phased launch → scale with bank SME networks.
Merchant numbers there are **targets, not actuals**.

## For banks and investors

- **Banks:** we need a sponsor / acquiring bank. We propose a **100-merchant, 90-day
  pilot** with clear success metrics and exit criteria —
  [`docs/BANK-PARTNERSHIP.md`](docs/BANK-PARTNERSHIP.md).
- **Investors:** raise scenarios **Pilot Tk 1.5 crore (~$125k) · Pre-seed Tk 3 crore
  (~$250k) · Seed Tk 6 crore (~$500k)** at ~Tk 120/$ — amount, instrument and valuation
  **TBD by founder** — [`docs/PITCH.md`](docs/PITCH.md).
- **Materials:** [deck (PPTX)](docs/presentation/NorthPay-Fundraising-Presentation.pptx) ·
  [deck (PDF)](docs/presentation/NorthPay-Fundraising-Presentation.pdf) ·
  [one-pager](docs/presentation/NorthPay-Investor-One-Pager.pdf) ·
  [sandbox demo video](docs/presentation/NorthPay-Sandbox-Demo.mp4) ·
  [FAQ](docs/FAQ.md) · [data room index](docs/DATA-ROOM.md).

## Branding

Marketing identity: **blue / white / yellow** — banner, "No POS Machine Needed" poster
and logo in [`branding/`](branding/README.md).

<p align="center"><img src="branding/northpay-logo-crop.jpg" alt="NorthPay logo" width="260"></p>

## Team and contact

**Abu Samet Ibna Haque**, Founder — BBA in International Business (Independent University,
Bangladesh); real-estate and digital-services operator in Dhaka; builder of True North Digital.

**Contact** — **Abu Samet Ibna Haque**, Founder · abusamet10@gmail.com · +880 1761-617876 (phone / WhatsApp) · Dhaka, Bangladesh · LinkedIn: https://www.linkedin.com/company/northpay-bd/

---

## Run the sandbox

```bash
pnpm install
docker compose up -d                       # Postgres + Redis
pnpm db:migrate && pnpm db:seed
pnpm test                                  # shared-types + backend
pnpm --filter @northpay/backend dev        # API on :4000
pnpm --filter @northpay/backend simulate   # end-to-end demo: authorise → clear → settle
```

Portal: `merchant-portal/` (`pnpm dev`). Android: open `android-app/` in Android Studio
and run the sandbox build. Sign-in is two-step; in sandbox the fixed code `123456`
(`SANDBOX_FIXED_OTP`) is accepted, and production refuses to start with it set.

### Tech stack

TypeScript · Fastify · Prisma 6 + PostgreSQL 16 · Redis 7 · Zod · Vitest ·
Kotlin + Jetpack Compose · Next.js + React · pnpm workspaces · Docker Compose.

---

<sub>**Disclaimer.** NorthPay is at sandbox / demo stage. It processes no real money and has
no live revenue, live merchants or signed bank partner. Live payments are subject to
Bangladesh Bank licensing and a licensed acquiring (sponsor) bank partner, and require a
PCI MPoC-certified kernel. All projections are illustrative, not actuals. Market figures:
[`docs/SOURCES.md`](docs/SOURCES.md).</sub>
