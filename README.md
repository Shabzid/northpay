<p align="center">
  <img src="branding/hero-banner.svg" alt="NorthPay — Bangladesh's Next-Gen SoftPOS · Tap to Pay on Any NFC Smartphone" width="100%">
</p>

<p align="center">
  <img src="branding/app-icon.svg" alt="NorthPay app icon" width="96">
</p>

<h1 align="center">NorthPay</h1>

<p align="center"><strong>Tap. Pay. Done. — No POS Machine Needed.</strong></p>

<p align="center">
  SoftPOS (Tap-to-Phone) + Bangla QR merchant acceptance platform for Bangladesh.<br>
  Turn any NFC Android phone into a payment terminal — no extra hardware.
</p>

<p align="center">
  <em>Status: complete sandbox platform (Phases 1–5). Live payments launch with a licensed
  acquirer / sponsor-bank partner under Bangladesh Bank regulation.</em>
</p>

---

## The problem

- Bangladesh is still a cash-heavy economy, and most small merchants cannot justify the
  cost, rental, and maintenance of a traditional POS terminal.
- Card acceptance stays concentrated in large urban outlets, while neighbourhood shops,
  cafés, pharmacies, and home-based sellers lose card and wallet sales every day.
- Bangladesh Bank is actively promoting interoperable **Bangla QR** acceptance — merchants
  need one simple way to accept cards, wallets, and QR together.

## The solution

NorthPay lets a merchant accept payments on the phone they already own:

- **Tap to Pay** — contactless Visa, Mastercard, UnionPay, TakaPay and
  Apple / Google / Samsung Pay via NFC SoftPOS.
- **Bangla QR** — EMVCo merchant-presented QR with immediate settlement.
- **Payment links** — share a link, get paid anywhere.
- **Merchant portal + acquirer console** — transactions, settlements, disputes,
  terminal fleet, eKYC, pricing, and clearing in one place.

> Café, pharmacy, grocery, fashion, f-commerce — if it has an NFC phone,
> it can accept cards and Bangla QR with NorthPay.

## What's built (Phases 1–5, verified in code)

| Phase | Delivered |
|---|---|
| **1 — Foundation** | Monorepo, shared types, money in integer poisha, MDR/VAT fee engine, PCI guards (raw card data cannot be stored), transaction state machine, 14-model Prisma data model with double-entry ledger |
| **2 — Backend** | Fastify API (`admin`, `merchant`, `terminal`, `public` routes), device-signed terminal requests, Play Integrity attestation + kill switch, AID/BIN switch routing (VisaNet, Banknet, UnionPay, NPSB), ARQC replay protection, velocity rules, Bangla QR (EMVCo MPM, CRC16, TSI), clearing with interchange/scheme/MDR/15% VAT split, T+1 settlement, cash sales, payment links, catalogue, disputes |
| **3 — Android SoftPOS** | Square-style Kotlin/Compose app: checkout, tender, tap-to-pay with timeout/cooldown, randomised PIN-on-Glass routed to the certified kernel, Bangla QR with TSI polling, receipts, history, items, EN/বাংলা, Keystore request signing, `FLAG_SECURE`, TLS pinning, offline sync |
| **4 — Portal** | Next.js merchant portal (overview, transactions, refund/void, settlement statements CSV/PDF, items, terminal pairing) + acquirer/admin console (eKYC, pricing, terminal fleet, velocity alerts, clearing, disputes with SLA) + public `/pay/[reference]` page |
| **5 — Docs & demo** | Architecture, MPoC integration guide, Bangladesh compliance checklist, spec audit, end-to-end sandbox demo |

Plus: two-step sign-in (MFA) for admin and merchant logins — merged into `main` (PR #2).

**Testing:** shared-types 78 + backend 150 tests pass (integration tests on Postgres/Redis);
portal lint, typecheck, and build pass with zero errors.

## Architecture

```mermaid
flowchart LR
    subgraph Merchant phone
        APP[NorthPay Android<br/>SoftPOS + Bangla QR]
    end
    subgraph NorthPay platform
        API[Fastify API<br/>device-signed requests]
        ENG[Transaction engine<br/>routing · velocity · fees]
        LED[Double-entry ledger<br/>clearing · T+1 settlement]
        PORTAL[Merchant portal +<br/>acquirer console]
    end
    subgraph Partner bank / acquirer
        SW[Switch / scheme rails<br/>VisaNet · Banknet · NPSB]
        SET[Settlement account<br/>bank + MFS payout]
    end
    APP -->|tap / QR / link| API
    API --> ENG --> LED
    ENG --> SW
    LED --> SET
    PORTAL --> API
```

## Tech stack

- **Backend:** TypeScript, Fastify, Prisma 6 + PostgreSQL 16, Redis 7, Zod, Vitest
- **Android:** Kotlin, Jetpack Compose, NFC, Android Keystore
- **Portal:** Next.js, React, TypeScript
- **Monorepo:** pnpm workspaces, Docker Compose for local development

## Security & compliance

- All card handling sits behind a `SoftPosKernelAdapter` boundary — only masked PAN,
  token, ARQC, and encrypted blobs ever leave it. Schemas reject card-like fields;
  the data model cannot hold PAN, Track 2, CVV, or PIN (enforced by tests).
- Online PIN entry is routed to the certified MPoC kernel; a release kernel that
  leaves PIN entry to the app is refused by policy.
- AES-256-GCM field encryption for sensitive data (e.g. NID, account numbers),
  HMAC PAN tokenisation, device binding + attestation + remote kill switch.
- **Two-step sign-in (MFA):** admins confirm with an authenticator-app code
  (TOTP, with one-time recovery codes) after their password; merchants confirm
  with a 6-digit SMS code to their registered mobile.
- **Regulatory path:** NorthPay is built to launch under a licensed acquirer /
  sponsor-bank partnership and Bangladesh Bank approval, following the PCI MPoC
  certification path. See [`docs/BD_COMPLIANCE_CHECKLIST.md`](docs/BD_COMPLIANCE_CHECKLIST.md),
  [`docs/MPOC_INTEGRATION_GUIDE.md`](docs/MPOC_INTEGRATION_GUIDE.md), and
  [`docs/SECURITY.md`](docs/SECURITY.md).

## Business model (model, not claimed revenue)

- Merchant discount rate (MDR) shared between acquirer bank, schemes/switch, and NorthPay.
- Bangla QR incentive economics for small-ticket payments, per Bangladesh Bank framework.
- Optional value-added services: payment links, catalogue/inventory, statements,
  multi-terminal management for chains.
- No terminal hardware cost to the merchant — onboarding is app-based.

## Market opportunity

Bangladesh has tens of millions of mobile-wallet users and a large base of small
merchants who still accept cash only, while card terminals remain a small fraction of
merchant outlets. NorthPay targets the long tail: cafés, pharmacies, grocery and
fashion retail, home-based and Facebook-commerce sellers, and service providers —
starting in Dhaka and expanding with partner-bank merchant networks.
*(Market figures to be sourced and updated in the investor deck; no traction or
revenue is claimed at this stage.)*

## Roadmap

See [`docs/ROADMAP.md`](docs/ROADMAP.md). In short: sandbox complete → sponsor-bank /
acquirer partnership → MPoC-certified kernel integration → 100-merchant pilot →
public launch → scale with bank merchant networks.

## For banks & investors

We are looking for:

1. **A sponsor bank / acquirer partner** to launch NorthPay under its licence —
   see [`docs/BANK-PARTNERSHIP.md`](docs/BANK-PARTNERSHIP.md) for what we need,
   what the bank gets, and a 100-merchant pilot plan.
2. **Seed fundraising** to complete certification, compliance, and pilot operations —
   see [`docs/PITCH.md`](docs/PITCH.md).

## Team

- **Abu Samet Ibna Haque** — Founder. BBA in International Business (Independent
  University, Bangladesh); real-estate and digital-services operator in Dhaka;
  builder of True North Digital.

Contact: Abu Samet Ibna Haque, Founder — abusamet10@gmail.com · Phone/WhatsApp +880 1761-617876 · Dhaka, Bangladesh

## Demo disclaimer

This repository is a **sandbox/demo platform**. It processes no real money.
Card acceptance in production requires a PCI MPoC-certified kernel, a licensed
acquirer/sponsor bank, and Bangladesh Bank approval. Demo data, sandbox issuers,
and test cards are used throughout.

## Quick start (sandbox)

```bash
pnpm install
docker compose up -d        # Postgres + Redis
pnpm --filter backend prisma migrate dev
pnpm dev                    # API + portal
```

Android app: open `android-app/` in Android Studio and run the sandbox build.

Portal sign-in is two-step: password, then an authenticator code (admin) or SMS
code (merchant). In sandbox the fixed code `123456` (`SANDBOX_FIXED_OTP`) is
accepted for both; production refuses to start with `SANDBOX_FIXED_OTP` set.


---


## Branding

Current brand identity (Dec 2026): **blue / white / yellow** — white "North" +
yellow "Pay" on blue, N-arrow with NFC waves. Master assets:
`branding/northpay-banner-wide.jpg` (wide banner, "Bangladesh's Next-Gen
SoftPOS") and `branding/northpay-poster-no-pos-machine.jpg` (square poster,
"No POS Machine Needed"). SVG recreations in `branding/` follow the same
palette for GitHub rendering. LinkedIn: https://www.linkedin.com/company/northpay-bd/

<p align="center"><img src="branding/logo.svg" alt="NorthPay" width="220"></p>
<p align="center"><em>NorthPay — Tap. Pay. Done.</em></p>
