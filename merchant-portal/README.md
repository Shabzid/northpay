# merchant-portal (Phase 4)

The NorthPay back office: a merchant portal and an acquirer / admin console in one Next.js App Router app.

Stack: Next.js 16, React 19, TypeScript (strict), Tailwind CSS 4, lucide-react, Recharts, qrcode.react. Small UI primitives live in `components/ui` (button, card, badge, input, dialog / drawer, table, segmented control).

## Run

```bash
pnpm install                      # from the repo root
pnpm --filter backend dev         # API on :4000 (optional, see "Data" below)
cd merchant-portal && pnpm dev    # portal on :3000
```

`NORTHPAY_API_URL` (default `http://localhost:4000`) is the backend the portal proxies `/np-api/*` to, so the browser never makes a cross-origin call.

Checks: `pnpm lint`, `pnpm typecheck`, `pnpm build`.

## Data: live API or sandbox

Each call goes to the backend with the signed-in role's token. The portal falls back to a deterministic **sandbox data set** (`lib/seed.ts`) when there is no session, the API is unreachable, or the token is rejected. The header badge shows which source you're on (**Live API** or **Sandbox data**).

The sandbox covers 30 days across all eight rails plus cash: Visa, Mastercard, UnionPay, TakaPay (NPSB), Apple Pay, Google Pay, Samsung Pay, Bangla QR. It also includes:

- declines 51, 55 and 59;
- a void and a refund;
- a payment link;
- settlements, disputes, velocity alerts;
- merchants in every eKYC state.

Actions taken in sandbox mode (refund, pairing, approving, clearing) update that in-memory store only.

Sandbox sign-in (`/login`, prefilled):

| Role | Login | Password |
|---|---|---|
| Merchant | +8801711000001 | Merchant#Sandbox1 |
| Admin / acquirer | admin@northpay.local | NorthPay#Sandbox1 |

## Pages

| Route | What it does |
|---|---|
| `/merchant` | KPIs (gross, net, count, average ticket), gross vs net chart, 9-method mix, settlement card, recent activity |
| `/merchant/transactions` | Filters (status, method, search), CSV export, lifecycle pills. The receipt drawer shows RRN, auth code, AID, switch, wallet, CVM and Gross / MDR / VAT / Net, with Refund, Void and Resend. |
| `/merchant/settlements` | Payout history; CSV statement and a printable statement (`/merchant/settlements/statement`, print to PDF) |
| `/merchant/items` | Item library, synced with the Android Library tab |
| `/merchant/terminals` | Phones and their status; **+ Pair New Phone** issues a one-time code and QR |
| `/admin/merchants` | eKYC queue and drawer (documents, NID last 4, risk); Card / TakaPay / QR MDR and CVM limit; Approve, Request info, Suspend, Reinstate |
| `/admin/terminals` | Fleet, Play Integrity attestation, velocity alerts (24h / 7d / 30d), suspend / resume, kill switch (typed TID confirmation) |
| `/admin/clearing` | Pipeline, **Run Clearing Batch**, per-switch fee split (interchange, scheme fee, margin, VAT), Bangla QR Incentive Tracker (≤ ৳2,000) |
| `/admin/disputes` | Chargebacks and NPSB complaints with live SLA countdowns; resolve as won, lost or closed |
| `/pay/[reference]` | Public hosted payment link: Bangla QR, amount, status polled every 3 s, sandbox "Simulate payment" |

The shell has:

- a collapsible 240 px sidebar;
- `/` to search pages, RRNs and card last 4;
- date ranges Today, 7D, 30D and Custom (Asia/Dhaka);
- an EN | বাংলা toggle (labels and Bengali digits);
- a Merchant ↔ Admin / Acquirer switch.

Money is always integer poisha, formatted by `formatBDT` with Indian grouping (`৳ 1,25,000.00`).

## Security notes

- The portal never receives a PAN, Track 2, PIN or CVV. The API only returns masked PANs (`•••• 4242`).
- Tokens are kept in `sessionStorage`, so they are cleared when the tab closes.
- CSV exports neutralise spreadsheet formula injection.
- `next.config.ts` sets `X-Frame-Options: DENY`, `nosniff`, a strict referrer policy and a permissions policy.
