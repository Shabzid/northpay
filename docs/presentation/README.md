# Fundraising presentation and one-pager

| File | What it is |
|---|---|
| [NorthPay-Fundraising-Presentation.pptx](NorthPay-Fundraising-Presentation.pptx) | 18-slide investor deck, with speaker notes and sources on every slide |
| [NorthPay-Fundraising-Presentation.pdf](NorthPay-Fundraising-Presentation.pdf) | The same deck as PDF |
| [NorthPay-Investor-One-Pager.pdf](NorthPay-Investor-One-Pager.pdf) | 2-page investor one-pager |
| [NorthPay-Sandbox-Demo.mp4](NorthPay-Sandbox-Demo.mp4) | 1 min 45 s sandbox demo: simulator log, merchant portal, payment link with Bangla QR, bank console. Captioned; title and closing cards carry the sandbox disclaimer |

All three are **generated**. Don't edit them by hand; change the script or the model and rebuild:

```bash
pip install python-pptx reportlab pillow      # once
python3 scripts/build-deck.py                 # needs LibreOffice (soffice) for the deck PDF
SOFFICE=/path/to/soffice python3 scripts/build-deck.py   # if soffice is not on PATH
```

- Slide content: [`scripts/build-deck.py`](../../scripts/build-deck.py)
- Financial numbers: [`scripts/fundraising_model.py`](../../scripts/fundraising_model.py), the same
  model behind [FINANCIALS.md](../FINANCIALS.md), so the deck and the docs cannot drift apart
- Market sources: [SOURCES.md](../SOURCES.md)

## Re-recording the demo video

The video is recorded by [`scripts/record-demo.mjs`](../../scripts/record-demo.mjs) with Playwright,
against the sandbox:

```bash
pnpm --filter @northpay/backend dev                     # API on :4000 (SANDBOX_MODE, SANDBOX_FIXED_OTP=123456)
(cd merchant-portal && pnpm build && pnpm start -p 3100)
pnpm --filter @northpay/backend simulate > /tmp/sim.txt # payments, clearing, T+1 settlement
# create a pending payment link from a terminal (POST /v1/terminal/payment-links), note its reference
PORTAL=http://localhost:3100 LINKREF=<reference> SIM_LOG=/tmp/sim.txt OUT=/tmp/demo node scripts/record-demo.mjs
ffmpeg -i /tmp/demo/*.webm -c:v libx264 -crf 26 -pix_fmt yuv420p -movflags +faststart docs/presentation/NorthPay-Sandbox-Demo.mp4
```

The video shows no Android screen: phone taps come from the sandbox simulator, which sends
the same device-signed requests as the app. A recording of a tap on a real NFC phone is
still to be made.

Slides: 1 Title · 2 Problem · 3 Solution · 4 Product · 5 Why now · 6 Market · 7 Business model ·
8 Competition · 9 Compliance & bank partnership · 10 Roadmap · 11 Bank pilot · 12 Financial
projections · 13 Use of funds · 14 The ask · 15 18-month milestones · 16 Team · 17 Data room ·
18 Closing.

<sub>Sandbox stage: no live payments, revenue, merchants or signed bank partner. Projections are
illustrative, not actuals. Ask amounts are scenarios, TBD by founder.</sub>
