# NorthPay × Bank Partnership Proposal

**For:** Bangladeshi acquiring banks considering a SoftPOS + Bangla QR programme for SME
merchants.

NorthPay is a SoftPOS (Tap-to-Phone) and Bangla QR acceptance platform, built end to end in
sandbox: backend, Android app, merchant portal and acquirer console, with 250 automated
tests passing. We are looking for a **sponsor / acquiring bank** to launch it under the
bank's licence, starting with a **100-merchant, 90-day pilot**.

> **Status:** sandbox only. No real money processed, no live merchants, no signed bank
> partner yet.

## 1. What NorthPay needs from the bank

| Need | Detail |
|---|---|
| Acquiring sponsorship | Merchant acquiring under the bank's licence and BIN / acquirer IDs |
| Switch access | NPSB / TakaPay, Visa, Mastercard and UnionPay connectivity through the bank's switch; Bangla QR acquiring |
| Settlement accounts | Merchant settlement and fee accounts; payout to bank accounts and MFS (bKash, Nagad, Rocket, Upay, Tap) |
| MPoC SDK route | Agreement on the PCI MPoC-certified SoftPOS SDK the bank and schemes accept |
| Regulatory cover | Bangladesh Bank approvals, eKYC standards, AML / CFT framework |
| Distribution | Co-branding and access to the bank's SME customer base |

## 2. What the bank gets

1. **SME merchant acquisition without hardware** — no terminals to buy, rent, deploy or repair.
2. **Bangla QR + SoftPOS in one app** — one programme answers the 1 July 2026 Bangla QR
   mandate *[S2]* and adds card acceptance.
3. **Fee share and deposits** — MDR share on card volume and merchant settlement balances.
4. **A ready platform** — transaction engine, double-entry ledger, clearing and fee split,
   dispute tooling, terminal fleet with kill switch, velocity controls, MFA.
5. **Visibility** — acquirer console with eKYC queue, pricing, clearing, QR incentive
   tracking and dispute SLAs.

## 3. Responsibility split (proposed)

| Area | Bank | NorthPay |
|---|---|---|
| Licence and Bangladesh Bank reporting | **Owner** | Data and reports |
| Merchant KYC / eKYC | Sets standards, approves | Collects documents in app / portal, review queue |
| AML / CFT, sanctions screening | **Owner** | Flags and data feeds |
| Risk and fraud | Oversight, limits | Velocity rules, attestation, kill switch, alerts |
| Chargebacks and disputes | Scheme-facing **owner** | Dispute workflow, evidence, merchant contact |
| Settlement and reconciliation | **Owner** of funds | Ledger, clearing files, statements |
| PCI MPoC | Accepts the SDK and attestation service | Integrates the certified SDK; app attestation |
| Merchant support | Escalation | First line (phone / WhatsApp, বাংলা) |

## 4. 100-merchant / 90-day pilot

```mermaid
gantt
    dateFormat  YYYY-MM-DD
    axisFormat  Day %j
    title 90-day pilot (day 1 = signed pilot agreement)
    section Phase A · Sandbox integration
    Terms, SDK choice, UAT connection     :a1, 2027-01-01, 30d
    section Phase B · Pilot merchants
    Recruit & onboard 100 merchants       :b1, after a1, 15d
    Live pilot, daily reconciliation      :b2, after a1, 45d
    section Phase C · Measure & roll out
    Review, go / no-go                    :c1, after b2, 15d
```

| Phase | Days | Work |
|---|---|---|
| **A — Sandbox integration** | 1–30 | Pilot agreement; MPoC SDK choice; connect NorthPay to the bank's UAT switch and settlement files; bank security review |
| **B — Pilot merchants** | 31–75 | Recruit 100 merchants in Dhaka (cafés, pharmacies, grocery, fashion, f-commerce); eKYC; app onboarding and training; live tap, Bangla QR and links; daily reconciliation |
| **C — Measure and roll out** | 76–90 | Review against metrics; go / no-go for phased launch |

**Success metrics (targets to agree with the bank):**

| Metric | Target |
|---|---|
| Merchants activated (≥ 1 transaction) | ≥ 80 of 100 |
| Active merchants in the last 30 days | ≥ 60% |
| Settlement accuracy (ledger vs bank) | 100%, zero unreconciled items |
| Authorisation success rate | ≥ 98% of valid attempts |
| Fraud / dispute rate | Below the bank's portfolio benchmark |
| Merchant satisfaction (NPS) | ≥ 30 |

**Exit criteria:** the bank can stop the pilot at any time. It ends early if a security
incident involves card data, if settlement does not reconcile for 3 consecutive days, or if
the dispute rate exceeds the agreed limit. Every terminal can be disabled centrally with the
kill switch.

## 5. Regulatory path

1. **Bank-sponsored model first** — NorthPay operates as the bank's technology provider;
   the bank holds the acquiring licence and the funds.
2. **Bangladesh Bank approval** for the programme, sought through the bank.
3. **NorthPay's own PSP / PSO licence** pursued in parallel, without blocking the pilot.

Detail: [BD_COMPLIANCE_CHECKLIST.md](BD_COMPLIANCE_CHECKLIST.md).

## 6. Economics *(model — to be agreed)*

- **Card MDR:** set by the bank within Bangladesh Bank rules (NPSB MDR capped at 1.15%
  *[S5]*); NorthPay proposes a share of the net MDR after interchange and scheme fees.
- **Bangla QR:** interchange 0%, with a Bangladesh Bank incentive of 0.10% / 0.20% on
  transactions ≤ Tk 2,000 *[S5]*; the sandbox already tracks incentive-eligible volume.
- **SaaS:** merchant subscription for premium tools, billed by NorthPay or bundled by the bank.
- **No hardware cost** to the bank or the merchant.

## 7. Risk controls already built

- Velocity rules per terminal and merchant; ARQC replay protection.
- Play Integrity device attestation, device binding, Keystore-signed requests.
- Remote terminal kill switch, suspend and resume.
- No card data stored; MFA on every portal login; audit log.
- Contactless CVM limits, with PIN-on-Glass routed to the certified kernel.

See [SECURITY.md](SECURITY.md). Questions banks usually ask: [FAQ.md](FAQ.md).

---

**Contact** — **Abu Samet Ibna Haque**, Founder · abusamet10@gmail.com · +880 1761-617876 (phone / WhatsApp) · Dhaka, Bangladesh · LinkedIn: https://www.linkedin.com/company/northpay-bd/

<sub>**Disclaimer.** NorthPay is at sandbox / demo stage. It processes no real money and has no live revenue, live merchants or signed bank partner. Live payments are subject to Bangladesh Bank licensing and a licensed acquiring (sponsor) bank partner. Projections are illustrative, not actuals. Market sources: [SOURCES.md](SOURCES.md).</sub>
