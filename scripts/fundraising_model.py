"""NorthPay illustrative 3-year projection model.

ILLUSTRATIVE PROJECTION — NOT ACTUALS. NorthPay has no live revenue, no live
merchants and no signed bank partner. Every number here is an assumption chosen
by the founder team for planning; change the assumptions below and re-run
`python3 scripts/build-deck.py` to regenerate the deck, one-pager and tables.

Units: Taka (Tk). 1 crore = 10,000,000. Reference FX ~Tk 120 / USD.
"""
from __future__ import annotations

CRORE = 10_000_000
FX = 120  # Tk per USD, reference only

# Per-year assumptions (Y1, Y2, Y3). Merchants are AVERAGE active merchants in the year.
SCENARIOS = {
    "Conservative": dict(
        merchants=(250, 1_500, 5_000), end_merchants=(500, 2_500, 7_500),
        tx_per_day=(3, 4, 5), ticket=(450, 500, 550), take_rate=(0.0025, 0.0025, 0.0025),
        saas_month=(300, 300, 350), paying_share=(0.5, 0.55, 0.6)),
    "Base": dict(
        merchants=(400, 2_500, 8_000), end_merchants=(800, 4_000, 12_000),
        tx_per_day=(4, 5, 6), ticket=(500, 550, 600), take_rate=(0.0025, 0.0025, 0.0025),
        saas_month=(400, 400, 450), paying_share=(0.6, 0.65, 0.7)),
    "Upside": dict(
        merchants=(600, 4_000, 13_000), end_merchants=(1_200, 6_500, 18_000),
        tx_per_day=(5, 6, 8), ticket=(550, 600, 650), take_rate=(0.0025, 0.0025, 0.0025),
        saas_month=(450, 450, 500), paying_share=(0.65, 0.7, 0.75)),
}

# Base-case cost assumptions (Tk per year), used for EBITDA and break-even.
COSTS = dict(
    team=(1.2 * CRORE, 2.4 * CRORE, 4.0 * CRORE),          # salaries: ~8 / ~16 / ~25 FTE
    infra_compliance=(0.5 * CRORE, 0.8 * CRORE, 1.2 * CRORE),  # cloud, MPoC SDK licence, audits, PCI, legal
    cac_per_new_merchant=(2_000, 1_800, 1_500),             # field sales + onboarding + training
    support_per_merchant_year=(600, 500, 450),
)


def project(name: str) -> list[dict]:
    a = SCENARIOS[name]
    rows = []
    prev_end = 0
    for y in range(3):
        m = a["merchants"][y]
        tpv = m * a["tx_per_day"][y] * 365 * a["ticket"][y]
        mdr_rev = tpv * a["take_rate"][y]
        saas_rev = m * a["paying_share"][y] * a["saas_month"][y] * 12
        revenue = mdr_rev + saas_rev
        new_merchants = a["end_merchants"][y] - prev_end
        prev_end = a["end_merchants"][y]
        cost = (COSTS["team"][y] + COSTS["infra_compliance"][y]
                + new_merchants * COSTS["cac_per_new_merchant"][y]
                + m * COSTS["support_per_merchant_year"][y])
        rows.append(dict(year=y + 1, merchants=m, end_merchants=a["end_merchants"][y],
                         tpv=tpv, mdr_rev=mdr_rev, saas_rev=saas_rev, revenue=revenue,
                         cost=cost, ebitda=revenue - cost))
    return rows


def cr(x: float, digits: int = 1) -> str:
    return f"Tk {x / CRORE:,.{digits}f} cr"


def break_even_merchants(name: str = "Base", year: int = 3) -> int:
    """Average active merchants at which revenue covers all costs, holding that year's
    per-merchant assumptions and fixed costs, and assuming no net new merchants (no CAC)."""
    a = SCENARIOS[name]; y = year - 1
    rev_per_m = (a["tx_per_day"][y] * 365 * a["ticket"][y] * a["take_rate"][y]
                 + a["paying_share"][y] * a["saas_month"][y] * 12)
    contrib = rev_per_m - COSTS["support_per_merchant_year"][y]
    fixed = COSTS["team"][y] + COSTS["infra_compliance"][y]
    return int(-(-fixed // contrib))


# Use of funds (placeholder split, TBD by founder) and ask scenarios (TBD by founder).
USE_OF_FUNDS = [("Product & MPoC certification", 35), ("Merchant acquisition", 25),
                ("Bank integration & compliance", 20), ("Team & operations", 15),
                ("Working capital", 5)]
ASKS = [("Pilot", 1.5), ("Pre-seed", 3.0), ("Seed", 6.0)]  # Tk crore

def markdown_tables() -> str:
    """Tables pasted into docs/FINANCIALS.md (regenerate after changing assumptions)."""
    out = []
    out.append("| Assumption | Conservative | Base | Upside |")
    out.append("|---|---|---|---|")
    def row(label, key, fmt):
        cells = [" / ".join(fmt(v) for v in SCENARIOS[s][key]) for s in SCENARIOS]
        out.append(f"| {label} | " + " | ".join(cells) + " |")
    row("Average active merchants (Y1 / Y2 / Y3)", "merchants", lambda v: f"{v:,}")
    row("Year-end active merchants", "end_merchants", lambda v: f"{v:,}")
    row("Transactions per merchant per day", "tx_per_day", str)
    row("Average ticket (Tk)", "ticket", lambda v: f"{v:,}")
    row("Net take-rate to NorthPay (% of TPV)", "take_rate", lambda v: f"{v*100:.2f}%")
    row("SaaS price (Tk / month)", "saas_month", str)
    row("Share of merchants paying SaaS", "paying_share", lambda v: f"{v*100:.0f}%")
    out.append("")
    for s in SCENARIOS:
        out.append(f"**{s}**\n")
        out.append("| Line (Tk crore) | Y1 | Y2 | Y3 |")
        out.append("|---|---|---|---|")
        rows = project(s)
        for label, key in [("TPV processed", "tpv"), ("MDR-share revenue", "mdr_rev"),
                           ("SaaS revenue", "saas_rev"), ("**Total revenue**", "revenue"),
                           ("Operating cost", "cost"), ("**EBITDA**", "ebitda")]:
            dig = 1 if key == "tpv" else 2
            out.append(f"| {label} | " + " | ".join(f"{r[key]/CRORE:,.{dig}f}" for r in rows) + " |")
        out.append("")
    return "\n".join(out)


if __name__ == "__main__" and "--markdown" in __import__("sys").argv:
    print(markdown_tables())
elif __name__ == "__main__":
    for s in SCENARIOS:
        print(s)
        for r in project(s):
            print(f"  Y{r['year']}: merchants {r['merchants']:>6,}  TPV {cr(r['tpv'])}  "
                  f"MDR {cr(r['mdr_rev'],2)}  SaaS {cr(r['saas_rev'],2)}  REV {cr(r['revenue'],2)}  "
                  f"COST {cr(r['cost'],2)}  EBITDA {cr(r['ebitda'],2)}")
    print("Break-even merchants (Base, Y3 unit economics):", break_even_merchants())
