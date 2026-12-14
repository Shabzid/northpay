# Sponsor bank target list

> **Internal: founder's outreach working file. Do not send it to banks.** It names banks and
> compares them. Research checked on 14 December 2026. Re-check each bank before you write.

NorthPay needs one **sponsor / acquiring bank** to run a 100-merchant, 90-day pilot under the
bank's licence ([BANK-PARTNERSHIP.md](BANK-PARTNERSHIP.md)). This file ranks the likely
candidates, gives the evidence behind each one, and has a first email for each.

## How the banks were picked

A good sponsor bank for NorthPay:

1. **Already acquires merchants** (POS and Bangla QR). It holds the acquirer IDs, the scheme
   memberships and the settlement set-up a pilot needs.
2. **Has no public SoftPOS product yet.** Banks that already have one (MTB, UCB) are less
   likely to sponsor a second.
3. **Wants small merchants.** NorthPay's case is the long tail that a Tk 15,000–20,000 POS
   terminal does not reach ([S6] in [SOURCES.md](SOURCES.md), a founder observation).
4. **Is financially sound.** A 2026 Bangladesh Bank report, as covered by The Business
   Standard, said 21 banks fell short of minimum capital. Check the bank's latest capital
   adequacy and NPL ratio before you commit time to it.

"No public SoftPOS product" means none was found in news, bank websites or press releases.
A bank may have one in development, so ask early in the first meeting.

## Ranked list

| # | Bank | Tier | Why it fits | Main risk |
|---|---|---|---|---|
| 1 | **BRAC Bank** | 1 | Large acquirer; its acquiring platform already supports QR and contactless; ranked 2nd in bank digital transactions | Large bank, slower to decide |
| 2 | **City Bank** | 1 | Sole American Express issuer and acquirer in Bangladesh; first with Google Wallet, so its cardholders already tap | May build or buy its own SoftPOS |
| 3 | **Eastern Bank (EBL)** | 1 | Runs merchant POS acquiring and its own merchant offers (EBL POS, EBL ZIP instalments) | Focus on larger merchants |
| 4 | **Dutch-Bangla Bank (DBBL)** | 1 | Largest digital-transaction bank; its POS machines already take QR and NFC | Strong in-house IT; may prefer to build |
| 5 | **Prime Bank** | 2 | CEO says the bank is pushing Bangla QR to SMEs and rural entrepreneurs | Acquiring scale not yet confirmed |
| 6 | **Southeast Bank** | 2 | Announced it can now acquire Bangla QR merchants; cards on the same app would extend that | Acquiring business is new; check capital position |
| 7 | **Pubali Bank** | 2 | Offers merchant POS; large branch network for onboarding outside Dhaka | Limited public detail on acquiring |

**Not first targets:** MTB (has MTB MuthoPay) and UCB (has Visa Accept). Approach them only if
the list above does not lead to a pilot, and then as a white-label or technology partner.

**Watch list:** Dhaka Bank has appointed a new head of digital financial services (LinkedIn post). A new leader may be open to new products, but there is no evidence yet of a merchant
acquiring push.

**Suggested order:** contact BRAC Bank, City Bank and Prime Bank first, in parallel. That
gives two large acquirers and one SME-focused bank. Add EBL and DBBL in the second week.

## Bank by bank

### 1. BRAC Bank

- **Evidence:** in 2021 FSS announced an omni-channel acquiring platform for BRAC Bank,
  covering online, mobile and in-store acceptance, with QR and contactless payments
  ([Finextra, 17 Nov 2021](https://www.finextra.com/pressarticle/90305/fss-to-provide-omni-channel-acquiring-platform-for-brac-bank)).
  BRAC Bank ranked second among banks by digital transaction value (9.32%) in a Bangladesh
  Bank report covered by The Business Standard
  ([TBS, 12 Nov 2026](https://www.tbsnews.net/economy/banking/dutch-bangla-brac-bank-lead-digital-transactions-bkash-dominates-mfs-1599996)).
- **Angle:** NorthPay's terminal API can sit in front of the acquiring platform the bank
  already runs. The pilot reaches small merchants without new hardware.
- **Ask for:** the head of cards / merchant acquiring, or the head of digital banking.
- **Confirm first:** whether the FSS platform is still in use, and whether a SoftPOS module
  from FSS is already planned.

### 2. City Bank

- **Evidence:** City Bank describes itself as "the sole issuer and acquirer of American
  Express Cards in Bangladesh" ([City Bank news page](https://www.citybankplc.com/news-media)).
  It launched Google Wallet / Google Pay with Mastercard and Visa in 2025
  ([City Bank](https://www.citybankplc.com/p/g-pay);
  [The Daily Star, Jun 2025](https://www.thedailystar.net/business/news/google-pay-launch-bangladesh-next-week-3919366)).
- **Angle:** its cardholders can already pay by tapping a phone, but they can only do it where
  there is an NFC terminal. NorthPay adds acceptance points. NorthPay already supports Amex
  contactless, which only City Bank acquires.
- **Ask for:** the head of cards (issuing and acquiring), or the American Express business lead.
- **Confirm first:** any Tap to Phone plans with Amex, Visa or Mastercard.

### 3. Eastern Bank (EBL)

- **Evidence:** EBL runs merchant POS acquiring and signs merchant agreements for "Merchant POS
  Acquiring & ZIP facilities" (EBL Facebook posts). It also runs EBL ZIP instalments at
  partner merchants ([TBS supplement](https://www.tbsnews.net/supplement/how-ebl-powering-cashless-connected-bangladesh-1245241)).
- **Angle:** NorthPay could put EBL acceptance, and later EBL ZIP, on small merchants'
  phones.
- **Ask for:** the head of cards / merchant acquiring.
- **Confirm first:** how many merchants are below the size where a POS terminal pays for itself.

### 4. Dutch-Bangla Bank (DBBL)

- **Evidence:** DBBL was first among banks by digital transaction value (9.50%) in the same
  report ([TBS, 12 Nov 2026](https://www.tbsnews.net/economy/banking/dutch-bangla-brac-bank-lead-digital-transactions-bkash-dominates-mfs-1599996)).
  It has the largest ATM network (4,907, per
  [Fintech News BD](https://fintechnewsbd.com/article/6a55f84ee093fab6254da8c9)), and its own
  FAQ says its POS machines generate QR codes and its newer ones accept NFC
  ([DBBL NexusPay FAQ](https://www.dutchbanglabank.com/nexuspay/faq_nexuspay.html)).
- **Angle:** DBBL already has the switch, QR and NFC. NorthPay is a faster way to reach
  merchants who will never get a DBBL terminal.
- **Ask for:** the head of cards / IT and the NexusPay product lead.
- **Risk:** DBBL builds a lot in-house. Lead with time to market and the PCI MPoC work,
  not features.

### 5. Prime Bank

- **Evidence:** in a Financial Express special issue on Bangla QR, Prime Bank's CEO said the
  bank is expanding merchant acceptance, "especially for SMEs and rural entrepreneurs", and
  has added Bangla QR to the MyPrime app
  ([The Financial Express](https://today.thefinancialexpress.com.bd/special-issues/bangla-qr-transition-to-cashless-society/prime-bank-reaching-out-to-clients-in-bangla-qr-push-1784662002)).
- **Angle:** that is NorthPay's target merchant, with cards added to the QR acceptance.
- **Ask for:** the head of retail / SME banking, or the head of cards.
- **Confirm first:** whether Prime acquires cards itself or only QR.

### 6. Southeast Bank

- **Evidence:** Southeast Bank announced that it is "now fully equipped to acquire Bangla QR
  merchants in accordance with Bangladesh Bank's guidelines" (Southeast Bank Facebook page).
- **Angle:** NorthPay gives the bank a merchant app, a portal and card acceptance at once,
  instead of building them one by one.
- **Ask for:** the head of cards or the head of digital banking.
- **Confirm first:** the bank's capital position, and whether its acquiring covers cards.

### 7. Pubali Bank

- **Evidence:** Pubali offers merchant POS terminals
  ([Pubali POS page](https://www.pubalibangla.com/MerchantPOS)) and has 490 ATMs
  ([Fintech News BD](https://fintechnewsbd.com/article/6a55f84ee093fab6254da8c9)).
- **Angle:** a large branch network for onboarding merchants outside Dhaka.
- **Ask for:** the head of cards.
- **Confirm first:** how big its merchant acquiring business is.

## First emails

Rules for every email:
- Keep it under 200 words. Attach the investor one-pager, not the deck.
- Say plainly that NorthPay is at sandbox stage.
- Ask for one thing: a 30-minute meeting.
- Send to a named person once you have one from LinkedIn or a mutual contact. A warm
  introduction beats any cold email.

### Template

> **Subject:** SoftPOS pilot for [Bank]'s small merchants: tap-to-phone and Bangla QR in one app
>
> Dear [Name],
>
> I am the founder of NorthPay, a SoftPOS and Bangla QR platform built for Bangladeshi
> merchants. It turns any NFC Android phone into a payment terminal for Visa, Mastercard,
> UnionPay, TakaPay, Amex and phone wallets, with Bangla QR and payment links in the same
> app, and a merchant portal and bank console.
>
> [Bank-specific paragraph, see below.]
>
> NorthPay is at sandbox stage. The full platform runs end to end with 250 automated tests,
> but it moves no real money and has no bank partner yet. That is why I am writing. We
> propose a 100-merchant, 90-day pilot under [Bank]'s acquiring licence, with funds held and
> settled by the bank, and clear exit criteria for the bank.
>
> Could we have 30 minutes in the next two weeks? I can show the sandbox live. The one-pager
> is attached.
>
> Kind regards,
> Abu Samet Ibna Haque
> Founder, NorthPay · abusamet10@gmail.com · +880 1761-617876
> https://www.linkedin.com/company/northpay-bd/

### Bank-specific paragraphs

- **BRAC Bank:** "BRAC Bank already runs an acquiring platform that supports QR and
  contactless payments. NorthPay can bring that acceptance to small merchants without a
  terminal, through a device-signed terminal API in front of the bank's existing set-up."
- **City Bank:** "City Bank cardholders can already pay by tapping their phones, and City Bank
  is the only Amex acquirer in Bangladesh. NorthPay adds tap acceptance, Amex included, at
  merchants who will never rent a POS terminal."
- **Eastern Bank:** "EBL already acquires merchants and runs EBL ZIP with its partners.
  NorthPay puts EBL acceptance on the merchant's own phone, which reaches smaller merchants
  at a lower cost."
- **Dutch-Bangla Bank:** "DBBL already has the switch, Bangla QR and NFC terminals. NorthPay
  is a faster route to merchants who will never get a terminal, with the PCI MPoC work
  planned around a certified SoftPOS SDK."
- **Prime Bank:** "Your recent focus on Bangla QR for SMEs and rural entrepreneurs is exactly
  NorthPay's merchant. NorthPay adds card and wallet taps to the same phone, so a small
  merchant can accept almost every customer."
- **Southeast Bank:** "Southeast Bank has just started acquiring Bangla QR merchants. NorthPay
  gives you the merchant app, portal and card acceptance together, rather than building them
  one at a time."
- **Pubali Bank:** "Pubali's branch network reaches merchants that terminal-based acquiring
  rarely serves. NorthPay lets those merchants accept cards and Bangla QR on their own phones."

## Tracking

| Bank | Contact (name, role) | Route (warm / cold) | Sent | Reply | Meeting | Next step |
|---|---|---|---|---|---|---|
| BRAC Bank | | | | | | |
| City Bank | | | | | | |
| Prime Bank | | | | | | |
| Eastern Bank | | | | | | |
| Dutch-Bangla Bank | | | | | | |
| Southeast Bank | | | | | | |
| Pubali Bank | | | | | | |

<sub>NorthPay is at sandbox / demo stage. It processes no real money and has no live revenue,
live merchants or signed bank partner. Live payments are subject to Bangladesh Bank licensing
and a licensed acquiring (sponsor) bank partner.</sub>
