# Certified SoftPOS SDK shortlist

> **Internal: founder's and engineering working file.** It compares vendors by name. Research
> checked on 14 December 2026, from public web pages only. No vendor has been contacted, and no
> price below is a quote. Re-check each vendor's PCI listing before you sign anything.

NorthPay's Android app is built so that the card-reading part can be swapped for a **certified
SoftPOS SDK** without touching the rest of the app ([MPOC_INTEGRATION_GUIDE.md](MPOC_INTEGRATION_GUIDE.md)).
Today the app runs a sandbox mock kernel; a release build refuses to take real cards until a
certified SDK is plugged in. This file picks which SDK to talk to first.

## What we need from an SDK

| Need | Why |
|---|---|
| **PCI MPoC listing** (Software, and ideally a full MPoC Solution with attestation and monitoring) | Card networks require it for phone-based acceptance. MPoC replaces the older CPoC (contactless only) and SPoC (PIN only) standards. Check the [PCI SSC MPoC listing](https://listings.pcisecuritystandards.org/assessors_and_solutions/mpoc_software). |
| **Visa, Mastercard, UnionPay contactless kernels** | These are the cards Bangladeshi banks issue and acquire. |
| **TakaPay / NPSB domestic card** | Bangladesh's domestic card. MTB's SoftPOS already takes TakaPay ([MTB MuthoPay page](https://www.mutualtrustbank.com/mtb-muthopay/)), so it can be done, but none of the vendors below says publicly that it supports TakaPay. This is the biggest open question. |
| **PIN-on-Glass** (PIN typed on the phone screen) | Above the contactless limit (CVM limit), cards ask for a PIN. Without PIN-on-Glass the merchant can only take small payments. |
| **Android 10+ support** on mid-range phones | Bangladeshi merchants mostly use mid-range Android phones. iPhone Tap to Pay is out of scope for now. |
| **Works with the sponsor bank's own host** | NorthPay sends authorisations to the bank's switch. The SDK must not force its own acquirer or processor. |
| **Commercial presence in Asia Pacific / South Asia** | Support hours, certification help and willingness to do a small first deal. |

## Candidates

Sources: each vendor's own site, and Mastercard's
[MPOS solution provider directory](https://www.mastercard.com/global/en/business/payments/commercial-payments/accept-payments/mobile-point-of-sale/mpos-partners.html)
(which lists commercial regions and an "early adoption" table of PCI MPoC identifiers).

| Vendor | PCI status (public) | Schemes (public) | PIN-on-Glass | Regions | Works with any acquirer? | Pricing (public) |
|---|---|---|---|---|---|---|
| **MyPinPad** (UK) | MPoC SDK v3.x `2024-01279.004`; MPoC Solution `2025-01279.005` (Mastercard table) | "Thirteen schemes", incl. domestic schemes (e.g. eftpos, Interac); kernels built in-house | Yes (PIN is core to its product) | APAC, Europe, LatAm, MEA (Mastercard directory); 28 countries per its site | Yes: connects to the bank's existing gateway | Not public |
| **Soft Space** (Malaysia), product *Fasstap* | Says "World's First Fully MPoC-Certified SoftPOS" | International and domestic schemes | Yes (MPoC) | All regions (Mastercard directory); SUNMI partner in APAC | Yes: SDK/API or white-label app | Not public |
| **Halo Dot** (South Africa, Synthesis Software) | MPoC SDK v4.0.3 `2024-01571.002`, Android 10–15; MPoC Solution `2026-01571.003` | Visa, Mastercard (others: ask) | Yes (MPoC) | All regions (Mastercard directory); cloud on AWS | Yes | Not public |
| **Neurogine n2Tap** (Malaysia) | Says "PCI SSC MPoC-certified" | Visa, Mastercard, MyDebit (a domestic scheme), Apple Pay, Google Pay, central-bank QR (DuitNow, QRIS, MMQR, PayNow) | Ask | MEA, APAC (Mastercard directory); built for Southeast Asia | Yes: "with the acquirer of your choice" | Not public |
| **Castles Technology** (Taiwan) | MPoC validation of Software, A&M service and Solution, [announced 23 Sep 2026](https://www.castlestech.com/castles-technology-achieves-pci-mpoc-validation-across-software-attestation-and-monitoring-am-service-and-mpoc-solution/) | Ask | Yes (MPoC) | Global terminal maker | Yes: SDK goes into an existing app | Not public |
| **Yazara** | MPoC SDK `2023-01402.002`; Solution `2024-01402.003` (Mastercard table) | Ask | Ask | All regions (Mastercard directory) | Ask: its verified app listed is Global Payments | Not public |

**Left out:** Rubean and Softpay (Mastercard directory lists Europe / North America only),
Viva.com (an acquirer, Europe), iKhokha (a South African merchant payments business). The rest of
the Mastercard directory (Cellfie, IBA Group, MayaSoft, Quest, SoftPOS by Worldline, Uvik,
m4bank) can be added if the first round fails.

## Recommendation

**First choice: MyPinPad.**
- It has both an MPoC SDK and a full MPoC Solution in Mastercard's table.
- It has a South Asian bank precedent: **NMB Bank Limited (Nepal)** is one of its verified apps,
  and NMB runs a live SoftPOS service ([NMB SoftPOS](https://nmb.com.np/services/nmb-softpos)).
- It writes its own kernels and already supports domestic schemes in other countries, so a
  TakaPay kernel is a realistic ask.
- It connects to the bank's existing gateway, which matches NorthPay's model.

**Backup: Soft Space (Fasstap).**
- It is based in Asia, sells to banks across APAC, claims a full MPoC certification, and
  already supports domestic schemes.
- It offers a white-label app as well as an SDK, which gives a fallback if integration runs late.

**Worth one call each:** Neurogine (closest to NorthPay's QR-plus-card idea, but Southeast
Asia focus) and Halo Dot (clear PCI identifiers, global cloud A&M).

The final pick depends on two answers no website gives: **TakaPay support** and **price**.
Ask the same questions of all three (below) and compare the answers in one table.

## How an SDK plugs into NorthPay

All card reading goes through one Kotlin interface, `MpocSdkBridge`
(`android-app/core/nfc/src/main/kotlin/com/northpay/core/nfc/certified/MpocSdkBridge.kt`).
Integrating a vendor means writing one class that implements it, and changing one binding in
`AppModule.kt`. Nothing else in the app changes.

| `MpocSdkBridge` member | What the vendor SDK provides |
|---|---|
| `vendor`, `sdkVersion`, `schemes` | SDK name, version and the card schemes its kernels support |
| `isReady()` | NFC present, device passes attestation, SDK initialised |
| `transact(request, onEvent)` | The tap: RF, the EMV kernels, card result (as a token or encrypted blob, never raw PAN) |
| `captureOnlinePin(card)` | PIN-on-Glass screen, PIN encrypted inside the SDK |
| `attachPin(card, pin)` | Encrypted PIN block added to the authorisation message |

NorthPay keeps: amount, CVM limit, MCC, terminal ID, timeouts, the backend, online
authorisation to the bank, clearing and settlement, the merchant portal. Raw PAN, Track 2 and
CVV never reach NorthPay's code or logs; the SDK hands back only encrypted data and masked
card details.

Rough engineering effort, from the integration guide's six steps: about **4–6 weeks** for
the bridge, PIN flow, backend message changes and test certification on a few phone models,
assuming the vendor gives sandbox keys and test cards in week one. This is our estimate, not
a vendor figure.

## What the sponsor bank has to provide

The SDK alone does not make a live terminal. The bank (or its processor) must supply:

1. **Acquirer set-up**: acquirer BIN / institution ID, merchant IDs and terminal IDs for
   SoftPOS terminals.
2. **Host connection**: the message spec for its switch (ISO 8583 variant), test host access,
   and support for SoftPOS terminal type flags.
3. **Keys**: PIN and data encryption keys (for example DUKPT) loaded through the vendor's
   remote key injection, with the bank's key custodians.
4. **Scheme registration**: register the SoftPOS solution with Visa, Mastercard and UnionPay
   under the bank's acquiring licence, and with NPSB for TakaPay.
5. **Regulator**: any Bangladesh Bank approval the bank needs for a new acceptance channel.
6. **Risk limits**: CVM limit, per-merchant daily limits, MCC restrictions.

## Questions to send each vendor

1. Is your SDK, and your full MPoC Solution (with attestation and monitoring), on the PCI SSC
   MPoC list today? Which listing numbers and Android versions?
2. Do you support **TakaPay (NPSB)** contactless? If not, would you build it, how long would it
   take, and who pays?
3. Which other schemes are certified now: Visa, Mastercard, UnionPay, Amex?
4. Is **PIN-on-Glass** included, and is it certified for online PIN with each scheme?
5. Do you have customers in **Bangladesh** or South Asia, and a support team in our time zone?
6. Can the SDK send authorisations to a bank's own host, with no forced processor? Which
   message formats do you support?
7. Who runs the attestation and monitoring back end: you (hosted) or the bank (on-premise)?
   Where is it hosted, and does that meet Bangladesh Bank data rules?
8. How does remote key injection work, and what does the bank need for it?
9. **Pricing**: set-up fee, per-device licence, per-transaction fee, or revenue share? Is there
   a pilot price for about 100 merchants for 90 days?
10. Minimum Android version and phone requirements (NFC, Android security patch level,
    hardware-backed key store)? Is there a list of tested phones?
11. Sandbox access: SDK, test keys and test cards. How soon after an NDA?
12. What does a new acquirer go through to go live with you, and how long does it usually take?

## Tracking

| Vendor | Contacted | NDA | Sandbox | TakaPay answer | Price received | Notes |
|---|---|---|---|---|---|---|
| MyPinPad | | | | | | |
| Soft Space | | | | | | |
| Neurogine | | | | | | |
| Halo Dot | | | | | | |
| Castles | | | | | | |

## Sources

- PCI SSC MPoC listing: <https://listings.pcisecuritystandards.org/assessors_and_solutions/mpoc_software>
- Mastercard MPOS solution provider directory: <https://www.mastercard.com/global/en/business/payments/commercial-payments/accept-payments/mobile-point-of-sale/mpos-partners.html>
- MyPinPad: <https://mypinpad.com/>, <https://mypinpad.com/solutions>
- NMB Bank (Nepal) SoftPOS: <https://nmb.com.np/services/nmb-softpos>
- Soft Space Fasstap: <https://landing.softspace.com.my/softpos/>
- Halo Dot: <https://www.halodot.io/>
- Neurogine n2Tap: <https://www.neurogine.com/n2tap.html>
- Castles Technology MPoC announcement: <https://www.castlestech.com/castles-technology-achieves-pci-mpoc-validation-across-software-attestation-and-monitoring-am-service-and-mpoc-solution/>
- MTB MuthoPay (TakaPay on SoftPOS in Bangladesh): <https://www.mutualtrustbank.com/mtb-muthopay/>
