# NorthPay — Investor Pitch

**Tap. Pay. Done.** — No POS Machine Needed.

NorthPay turns any NFC Android phone into a payment terminal for Bangladeshi merchants:
contactless cards and wallets (SoftPOS), Bangla QR and payment links in one app, with a
merchant portal and a bank console. This narrative follows the
[18-slide deck](presentation/NorthPay-Fundraising-Presentation.pdf) slide for slide.

> **Stage:** sandbox platform complete. No live revenue, no live merchants, no signed bank
> partner yet. Market figures carry a source tag from [SOURCES.md](SOURCES.md).

## 1. Problem

- Most small merchants still take **cash only**: neighbourhood shops, cafés, pharmacies,
  f-commerce sellers.
- A POS terminal costs **~Tk 15,000–20,000 plus 1–2% MDR** *(market observation [S6])*.
- Bangladesh has **~161,000 POS terminals, ~87% urban** (September 2026) *[S3]*, against
  **~262 million MFS accounts** *[S4]*. Card acceptance does not reach the long tail.

## 2. Solution

- **SoftPOS:** Visa, Mastercard, UnionPay, TakaPay, Amex, Apple Pay, Google Pay and
  Samsung Pay contactless on the merchant's own NFC phone.
- **Bangla QR** on the same phone, plus **payment links**.
- **Merchant portal** (transactions, refunds, statements, items, terminals) and
  **acquirer console** (eKYC, pricing, terminal fleet, clearing, disputes).
- **Settlement:** Bangla QR immediate, cards T+1, payout to bank or MFS (bKash, Nagad,
  Rocket, Upay, Tap) — through the sponsor bank.

## 3. Product — what is built

| Phase | Delivered (sandbox) |
|---|---|
| 1 Foundation | Poisha money engine, MDR/VAT fee engine, PCI guards, 14-model Prisma schema, double-entry ledger |
| 2 Backend | Fastify APIs, transaction engine, switch routing, ARQC replay protection, velocity checks, Bangla QR, clearing and settlement |
| 3 Android | Kotlin/Compose SoftPOS app: NFC checkout, PIN-on-Glass routed to the kernel, QR, receipts, history, items, onboarding |
| 4 Portal | Merchant portal, acquirer console, public `/pay/[reference]` |
| 5 Docs | Architecture, MPoC guide, compliance checklist, spec audit, end-to-end demo |
| MFA | Two-step sign-in (TOTP for admins, SMS for merchants), merged |

**250 automated tests pass** (78 shared-types + 172 backend, 14 December 2026).
Not yet done: MPoC-certified SDK integration, bank switch connection, live money.

## 4. Why now

- **Bangla QR is mandatory for all merchant QR payments from 1 July 2026**, and instant settlement
  starts 1 October 2026 *[S2]*. Merchant QR now runs on one national standard.
- ~9.63 lakh merchants already accept Bangla QR, with ~Tk 2,700 crore of volume in 2025
  *[S1]* — QR has trained merchants; cards on the same phone are the next step.
- NFC Android phones are common, and certified SoftPOS SDKs make PCI MPoC achievable
  for a small team.

## 5. Market

| Figure | Value | Source |
|---|---|---|
| Bangla QR merchants | ~9.63 lakh (end-2025) | [S1] |
| Bangla QR volume | ~Tk 2,700 crore (2025) | [S1] |
| POS terminals | ~161,000, ~87% urban (Sep 2026) | [S3] |
| MFS accounts | ~262 million | [S4] |
| Pricing rules | NPSB MDR cap 1.15%; QR interchange 0% + BB incentive 0.10% / 0.20% (≤ Tk 2,000) | [S5] |

Beachhead: Dhaka cafés, pharmacies, grocery and fashion retail, f-commerce sellers.
No TAM figure is claimed until it can be sourced.

## 6. Business model *(model, not revenue)*

1. **MDR share** with the sponsor bank on card volume.
2. **SaaS subscription** for merchant tools (portal, statements, multi-terminal, catalogue).
3. **Value-added services:** payment links, chain management, later bank-led
   working-capital referrals.

Bangla QR has 0% interchange, so QR volume earns through SaaS and services, not MDR.

## 7. Business-model assumptions

Net take-rate to NorthPay 0.25% of TPV; SaaS Tk 400–450 / month for 60–70% of merchants
(base case). Full table: [FINANCIALS.md](FINANCIALS.md).

## 8. Competition

| Player | What they offer | NorthPay's angle |
|---|---|---|
| MTB MuthoPay | Bank SoftPOS for its merchants | Multi-bank partner model, QR + cards in one SME app |
| UCB with Visa Accept | Bank SoftPOS on Visa's programme | Merchant tools (portal, links, statements, বাংলা UI) |
| Bank POS terminals | Hardware POS, rental, urban | No hardware; app onboarding |
| bKash / Nagad merchant QR | Wallet QR acceptance | Adds cards and Bangla QR interoperability |

NorthPay is **not the first** SoftPOS in Bangladesh. It competes on Bangla QR + cards in one
app, SME distribution through partner banks, and merchant experience.

## 9. Compliance and the sponsor-bank model

- Launch under a licensed acquiring bank; Bangladesh Bank approval through the bank;
  NorthPay's own PSP/PSO licence pursued in parallel.
- PCI MPoC through a pre-certified SDK ([MPOC_INTEGRATION_GUIDE.md](MPOC_INTEGRATION_GUIDE.md)).
- No card data stored by design; MFA; device attestation and kill switch
  ([SECURITY.md](SECURITY.md), [BD_COMPLIANCE_CHECKLIST.md](BD_COMPLIANCE_CHECKLIST.md)).

## 10. Roadmap

Q1 sponsor-bank terms and MPoC SDK selection → Q2 UAT and pilot → Q3–Q4 approval and
phased launch → 2028 scale. Details and targets: [ROADMAP.md](ROADMAP.md).

## 11. Bank pilot

**100 merchants, 90 days, Dhaka.** Sandbox-to-UAT integration → pilot merchants → measure
and roll out. Success metrics and exit criteria: [BANK-PARTNERSHIP.md](BANK-PARTNERSHIP.md).

## 12. Financial projections *(illustrative — not actuals)*

Base case: revenue **Tk 0.19 cr / 1.41 cr / 5.65 cr** (Y1–Y3), on 400 / 2,500 / 8,000
average active merchants. EBITDA is negative in all three years of the base case;
upside reaches positive EBITDA in Y3. Every assumption is shown in [FINANCIALS.md](FINANCIALS.md).

## 13. Use of funds *(placeholder split, TBD by founder)*

Product & MPoC certification 35% · Merchant acquisition 25% · Bank integration &
compliance 20% · Team & operations 15% · Working capital 5%.

## 14. The ask *(scenarios — TBD by founder)*

| Scenario | Amount | ~USD (Tk 120/$) | Gets NorthPay to |
|---|---|---|---|
| Pilot | Tk 1.5 crore | ~$125k | MPoC SDK, bank UAT, 100-merchant pilot |
| Pre-seed | Tk 3 crore | ~$250k | Pilot + phased launch with first partner bank |
| Seed | Tk 6 crore | ~$500k | Covers the base-case Y1–Y2 operating loss (~Tk 4.2 cr) with buffer |

No valuation or instrument is proposed here.

## 15. 18-month milestones

See [ROADMAP.md](ROADMAP.md#18-month-milestones). All merchant numbers are targets.

## 16. Team

**Abu Samet Ibna Haque**, Founder — BBA in International Business (Independent University,
Bangladesh); real-estate and digital-services operator in Dhaka; builder of True North
Digital. Hiring plan by funding scenario: [ROADMAP.md](ROADMAP.md#hiring-plan-by-funding-scenario).

## 17. Data room

Index with honest status: [DATA-ROOM.md](DATA-ROOM.md). Questions: [FAQ.md](FAQ.md).

## 18. Closing

**Tap. Pay. Done.** Bangla QR is now mandatory; NorthPay puts cards next to it on the phone
the merchant already has.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| Licensing / certification timeline | Sponsor-bank model first; compliance checklist ready; pre-certified SDK |
| No signed bank partner yet | Pilot designed to be low-cost and low-risk for the bank; outreach to several banks planned |
| Merchant trust | Bank-branded launch, transparent settlement, T+1 / instant QR |
| Fraud and chargebacks | Velocity rules, device attestation, kill switch, dispute SLA tooling |
| Incumbent SoftPOS offers | Compete on QR + cards in one app, SME distribution, merchant tools |

---

**Contact** — **Abu Samet Ibna Haque**, Founder · abusamet10@gmail.com · +880 1761-617876 (phone / WhatsApp) · Dhaka, Bangladesh · LinkedIn: https://www.linkedin.com/company/northpay-bd/

<sub>**Disclaimer.** NorthPay is at sandbox / demo stage. It processes no real money and has no live revenue, live merchants or signed bank partner. Live payments are subject to Bangladesh Bank licensing and a licensed acquiring (sponsor) bank partner. Projections are illustrative, not actuals. Market sources: [SOURCES.md](SOURCES.md).</sub>
