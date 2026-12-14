# NorthPay Roadmap

Where NorthPay is today, and the 18 months from funding to scale. **Merchant numbers are
targets, not actuals.** Dates assume funding and a sponsor-bank pilot agreement in
Q1 2027; each later quarter moves if those slip.

## Done — sandbox platform (2026)

- ✅ **Phase 1 — Foundation:** shared types, poisha money engine, MDR / VAT fee engine,
  PCI guards, 14-model Prisma schema, double-entry ledger
- ✅ **Phase 2 — Backend:** Fastify APIs, transaction engine, switch routing, ARQC replay
  protection, velocity checks, Bangla QR, clearing and settlement
- ✅ **Phase 3 — Android SoftPOS:** NFC checkout, PIN-on-Glass routed to the kernel,
  Bangla QR, receipts, history, items, onboarding
- ✅ **Phase 4 — Portal:** merchant portal, acquirer console, public pay page
- ✅ **Phase 5 — Docs and demo:** architecture, MPoC guide, compliance checklist, spec
  audit, end-to-end demo
- ✅ **MFA:** two-step sign-in for admins and merchants (merged, PR #2)
- ✅ 250 automated tests passing; brand identity and LinkedIn page live

## 18-month milestones

| Quarter | Product | Bank and licensing | Merchants *(target)* | Team |
|---|---|---|---|---|
| **Q1 2027** | MPoC SDK selected and integrated in a test build | Sponsor-bank pilot agreement; bank security review | — | Founder + 2 engineers |
| **Q2 2027** | Bank UAT connection; production hardening (KMS / HSM, monitoring) | UAT sign-off; programme filed with Bangladesh Bank through the bank | **100-merchant / 90-day pilot** | + field ops lead, support |
| **Q3 2027** | MPoC certification complete; pilot fixes; SMS gateway live | Pilot review; go-live approval | 300 | + 2 field sales |
| **Q4 2027** | Merchant SaaS tier; chain / multi-terminal tools | Phased launch with the sponsor bank | 800 | ~8 FTE |
| **Q1 2028** | Payment links and catalogue upgrades; analytics | Second bank conversation; own PSP / PSO licence application | 1,800 | ~12 FTE |
| **Q2 2028** | Value-added services (bank-led working-capital referrals) | Licence process ongoing | 3,000 | ~16 FTE |

These targets match the base case in [FINANCIALS.md](FINANCIALS.md): 800 merchants at the end
of Y1, 4,000 at the end of Y2.

## Hiring plan by funding scenario

| Scenario *(TBD by founder)* | Team it funds | What it covers |
|---|---|---|
| **Pilot — Tk 1.5 crore** | Founder + 2 engineers + 1 ops / support | Q1–Q3 2027: SDK, UAT, pilot |
| **Pre-seed — Tk 3 crore** | + 2 field sales, 1 compliance | Through phased launch (Q4 2027) |
| **Seed — Tk 6 crore** | ~12–16 FTE by mid-2028 | Full 18 months, second bank, licence process |

## Later

- iOS Tap to Pay (subject to Apple entitlement and partner readiness)
- Expansion beyond Dhaka through partner-bank branch networks
- Tourist / NRB acceptance corridors (subject to regulation)

Related: [PITCH.md](PITCH.md) · [BANK-PARTNERSHIP.md](BANK-PARTNERSHIP.md) · [DATA-ROOM.md](DATA-ROOM.md)

---

**Contact** — **Abu Samet Ibna Haque**, Founder · abusamet10@gmail.com · +880 1761-617876 (phone / WhatsApp) · Dhaka, Bangladesh · LinkedIn: https://www.linkedin.com/company/northpay-bd/

<sub>**Disclaimer.** NorthPay is at sandbox / demo stage. It processes no real money and has no live revenue, live merchants or signed bank partner. Live payments are subject to Bangladesh Bank licensing and a licensed acquiring (sponsor) bank partner. Projections are illustrative, not actuals. Market sources: [SOURCES.md](SOURCES.md).</sub>
