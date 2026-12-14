# NorthPay — Financial Projections

> **ILLUSTRATIVE PROJECTION — NOT ACTUALS.** NorthPay has no live revenue, no live merchants
> and no signed bank partner. Every number below comes from the assumptions shown next to
> it. The pilot exists to test those assumptions.

The model lives in [`scripts/fundraising_model.py`](../scripts/fundraising_model.py). The
tables below are its output (`python3 scripts/fundraising_model.py --markdown`), and the
deck and one-pager read the same model, so the numbers cannot drift apart. Units: Taka;
1 crore = 10,000,000; reference rate ~Tk 120 / USD.

## 1. Revenue logic

```
TPV          = average active merchants × transactions per day × 365 × average ticket
MDR revenue  = TPV × net take-rate to NorthPay
SaaS revenue = average active merchants × share paying × monthly price × 12
Revenue      = MDR revenue + SaaS revenue
```

- **Net take-rate 0.25% of TPV** is NorthPay's share after interchange, scheme fees and the
  bank's share, blended across cards and Bangla QR. Bangla QR has 0% interchange *[S5]*, so
  QR volume earns little MDR; this is why SaaS is half of revenue in every scenario.
- **SaaS** covers portal, statements, multiple terminals and catalogue.

## 2. Assumptions and results

| Assumption | Conservative | Base | Upside |
|---|---|---|---|
| Average active merchants (Y1 / Y2 / Y3) | 250 / 1,500 / 5,000 | 400 / 2,500 / 8,000 | 600 / 4,000 / 13,000 |
| Year-end active merchants | 500 / 2,500 / 7,500 | 800 / 4,000 / 12,000 | 1,200 / 6,500 / 18,000 |
| Transactions per merchant per day | 3 / 4 / 5 | 4 / 5 / 6 | 5 / 6 / 8 |
| Average ticket (Tk) | 450 / 500 / 550 | 500 / 550 / 600 | 550 / 600 / 650 |
| Net take-rate to NorthPay (% of TPV) | 0.25% / 0.25% / 0.25% | 0.25% / 0.25% / 0.25% | 0.25% / 0.25% / 0.25% |
| SaaS price (Tk / month) | 300 / 300 / 350 | 400 / 400 / 450 | 450 / 450 / 500 |
| Share of merchants paying SaaS | 50% / 55% / 60% | 60% / 65% / 70% | 65% / 70% / 75% |

**Conservative**

| Line (Tk crore) | Y1 | Y2 | Y3 |
|---|---|---|---|
| TPV processed | 12.3 | 109.5 | 501.9 |
| MDR-share revenue | 0.03 | 0.27 | 1.25 |
| SaaS revenue | 0.04 | 0.30 | 1.26 |
| **Total revenue** | 0.08 | 0.57 | 2.51 |
| Operating cost | 1.81 | 3.63 | 6.17 |
| **EBITDA** | -1.74 | -3.06 | -3.66 |

**Base**

| Line (Tk crore) | Y1 | Y2 | Y3 |
|---|---|---|---|
| TPV processed | 29.2 | 250.9 | 1,051.2 |
| MDR-share revenue | 0.07 | 0.63 | 2.63 |
| SaaS revenue | 0.12 | 0.78 | 3.02 |
| **Total revenue** | 0.19 | 1.41 | 5.65 |
| Operating cost | 1.88 | 3.90 | 6.76 |
| **EBITDA** | -1.70 | -2.49 | -1.11 |

**Upside**

| Line (Tk crore) | Y1 | Y2 | Y3 |
|---|---|---|---|
| TPV processed | 60.2 | 525.6 | 2,467.4 |
| MDR-share revenue | 0.15 | 1.31 | 6.17 |
| SaaS revenue | 0.21 | 1.51 | 5.85 |
| **Total revenue** | 0.36 | 2.83 | 12.02 |
| Operating cost | 1.98 | 4.35 | 7.51 |
| **EBITDA** | -1.61 | -1.53 | 4.51 |
### Worked example — base case, Year 1

- TPV = 400 × 4 × 365 × Tk 500 = Tk 292,000,000 = **Tk 29.2 crore**
- MDR revenue = 29.2 crore × 0.25% = **Tk 0.07 crore** (Tk 7.3 lakh)
- SaaS revenue = 400 × 60% × Tk 400 × 12 = **Tk 0.12 crore** (Tk 11.5 lakh)
- Revenue = **Tk 0.19 crore**
- Cost = team Tk 1.2 cr + infrastructure & compliance Tk 0.5 cr + 800 new merchants ×
  Tk 2,000 acquisition + 400 × Tk 600 support = **Tk 1.88 crore**
- EBITDA = **−Tk 1.70 crore**

## 3. Cost assumptions (all scenarios)

| Cost line | Y1 | Y2 | Y3 |
|---|---|---|---|
| Team (salaries; ~8 / ~16 / ~25 FTE) | Tk 1.2 cr | Tk 2.4 cr | Tk 4.0 cr |
| Infrastructure & compliance (cloud, MPoC SDK licence, audits, legal) | Tk 0.5 cr | Tk 0.8 cr | Tk 1.2 cr |
| Acquisition cost per new merchant | Tk 2,000 | Tk 1,800 | Tk 1,500 |
| Support cost per active merchant per year | Tk 600 | Tk 500 | Tk 450 |

## 4. Break-even logic

Holding base-case Year 3 unit economics (revenue per merchant about Tk 7,060 a year; support
Tk 450), fixed costs of Tk 5.2 crore are covered at about **7,900 average active merchants**
with no new-merchant acquisition spend. The base case reaches 8,000 in Y3 but is still
spending on growth, so EBITDA stays negative (−Tk 1.11 cr); the upside case turns positive
in Y3, the conservative case does not within three years.

**Cumulative base-case operating loss, Y1 + Y2: ~Tk 4.2 crore.** That is the main input to
the size of the raise below.

## 5. Sanity check — the assumption to test first

Bangla QR averaged roughly Tk 28,000 of volume per merchant in 2025 (Tk 2,700 crore across
~9.63 lakh merchants *[S1]*), an average that includes many dormant merchants. The base case
assumes about **Tk 7.3 lakh per active NorthPay merchant in Y1** (4 transactions a day at
Tk 500), because it targets merchants who also take cards. That gap is large; **the pilot's
first job is to measure real transactions per merchant per day and average ticket**, and
this model should be rerun with pilot data before any later raise.

### Comparison with the earlier reference figures

An earlier founder draft used base-case revenue of about Tk 0.5 / 4.5 / 22.8 crore. Recomputed
here with the assumptions shown, the base case is **Tk 0.19 / 1.41 / 5.65 crore**. Reaching the
earlier figures needs roughly the upside merchant count plus higher volume per merchant than
we can defend today, so we present the lower, explained numbers.

## 6. Use of funds *(placeholder split — TBD by founder)*

| Use | Share | Of Tk 3 cr (pre-seed) | Of Tk 6 cr (seed) |
|---|---|---|---|
| Product & MPoC certification | 35% | Tk 1.05 cr | Tk 2.10 cr |
| Merchant acquisition | 25% | Tk 0.75 cr | Tk 1.50 cr |
| Bank integration & compliance | 20% | Tk 0.60 cr | Tk 1.20 cr |
| Team & operations | 15% | Tk 0.45 cr | Tk 0.90 cr |
| Working capital | 5% | Tk 0.15 cr | Tk 0.30 cr |

## 7. Ask scenarios *(TBD by founder)*

| Scenario | Amount | ~USD | What it funds |
|---|---|---|---|
| Pilot | Tk 1.5 crore | ~$125k | MPoC SDK, bank UAT, 100-merchant / 90-day pilot |
| Pre-seed | Tk 3 crore | ~$250k | Pilot and phased launch with the first bank |
| Seed | Tk 6 crore | ~$500k | Base-case Y1–Y2 loss (~Tk 4.2 cr) with buffer |

No valuation, instrument or terms are proposed in this document.

---

**Contact** — **Abu Samet Ibna Haque**, Founder · abusamet10@gmail.com · +880 1761-617876 (phone / WhatsApp) · Dhaka, Bangladesh · LinkedIn: https://www.linkedin.com/company/northpay-bd/

<sub>**Disclaimer.** NorthPay is at sandbox / demo stage. It processes no real money and has no live revenue, live merchants or signed bank partner. Live payments are subject to Bangladesh Bank licensing and a licensed acquiring (sponsor) bank partner. Projections are illustrative, not actuals. Market sources: [SOURCES.md](SOURCES.md).</sub>
