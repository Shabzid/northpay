# NorthPay architecture

NorthPay turns an NFC Android phone into a payment terminal for Bangladeshi merchants. It accepts contactless cards, phone wallets and Bangla QR, and settles the money to the merchant's bank account.

- **Cards:** Visa, Mastercard, UnionPay and TakaPay.
- **Wallets:** Apple Pay, Google Pay and Samsung Pay.
- **Bangla QR:** paid from bKash, Nagad or any bank app.

This document covers:

- how the system is split into layers;
- how a payment moves through it;
- where each piece lives in the repository.

## 1. The four layers

```mermaid
flowchart TB
    PORTAL["merchant-portal<br/>merchant + acquirer console"]

    subgraph L1["Layer 1 · Merchant phone (android-app)"]
        direction LR
        UI["SoftPOS app<br/>checkout · pos · history · receipts"]
        NFC["NFC controller · NfcSessionManager<br/>reader mode · 30 s timeout · cooldown"]
        SEC["Security environment · DeviceIntegrityGuard<br/>Keystore keys · FLAG_SECURE · TLS pinning"]
    end

    subgraph L2["Layer 2 · EMV kernel boundary (PCI MPoC)"]
        direction LR
        K["SoftPosKernelAdapter<br/>MockEmvNfcAdapter (sandbox)<br/>MpocSdkKernelAdapter (certified SDK)"]
        PIN["PIN-on-Glass<br/>certified PIN component → encrypted PIN block"]
    end

    subgraph L3["Layer 3 · Payment processing (backend)"]
        direction LR
        GW["API gateway<br/>device signature · JWT · attestation<br/>kill switch · idempotency"]
        RISK["Risk<br/>ARQC replay guard · velocity (59)<br/>CVM limit (55)"]
        SW["AcquirerSwitchAdapter<br/>routes by AID / BIN"]
        NETS["VisaNet · Mastercard Banknet<br/>UnionPay Network · NPSB<br/>(sandbox issuer locally)"]
    end

    subgraph L4["Layer 4 · Transaction lifecycle (backend)"]
        direction LR
        AUTH["1 · Authorisation<br/>real time"]
        CLR["2 · Clearing<br/>interchange + scheme fee<br/>+ MDR + 15% VAT"]
        STL["3 · Settlement<br/>cards T+1 BEFTN<br/>Bangla QR instant"]
        LED[("Double-entry ledger<br/>PostgreSQL")]
    end

    UI --> NFC
    SEC -. guards .- UI
    NFC --> K
    K --> PIN
    K -- "masked PAN · token · ARQC + UN · encrypted blob<br/>(signed HTTPS)" --> GW
    GW --> RISK --> SW --> NETS
    NETS --> AUTH --> CLR --> STL
    AUTH & CLR & STL --> LED
    PORTAL -- "merchant / admin JWT" --> GW
```

| Layer | What it owns | Code |
|---|---|---|
| 1. Merchant phone | Amount entry in ৳, catalogue and cart, tap screen, Bangla QR display, receipts, EN / বাংলা. Holds the device key in Android Keystore and refuses to run on a rooted or tampered device. | `android-app/feature/*`, `core/nfc`, `core/security` |
| 2. Kernel boundary | Talking to the card, PPSE / AID selection, cryptogram, PIN. It hands back only a masked PAN, a token, the AID, TVR, CVM, ARQC + unpredictable number and an encrypted blob. | `core/nfc/kernel/SoftPosKernelAdapter.kt`, `core/nfc/sandbox`, `core/nfc/certified` |
| 3. Processing | Authenticates the phone, checks risk, routes to the right network, records the result. | `backend/src/routes`, `services/transactions.ts`, `acquirer/` |
| 4. Lifecycle | Authorisation → clearing → settlement, every money movement posted as balanced journals. | `services/settlement.ts`, `services/pricing.ts`, `ledger/`, `packages/shared-types/src/fees.ts` |

### Why the boundary sits at Layer 2

All code that could see card data runs behind one interface, `SoftPosKernelAdapter`. Today that is the sandbox `MockEmvNfcAdapter`. In production it is a PCI MPoC-certified vendor SDK, and swapping it changes nothing above it; see [MPOC_INTEGRATION_GUIDE.md](MPOC_INTEGRATION_GUIDE.md).

The backend never receives a full card number. Its request validation also rejects any body that carries a field named like one (`pan`, `track2`, `cvv`, `pin`…), so card data cannot slip in by accident.

## 2. Transaction lifecycle

```mermaid
stateDiagram-v2
    [*] --> INITIATED: sale created (card tap or QR shown)
    INITIATED --> AUTHORIZED: issuer approves (00)
    INITIATED --> FAILED: declined (05 51 55 59 91), QR expired, switch error
    AUTHORIZED --> CAPTURED: captured with the sale (SoftPOS purchase)
    AUTHORIZED --> VOIDED: cancelled before capture
    CAPTURED --> VOIDED: void, same batch, before clearing
    CAPTURED --> REFUNDED: fully refunded after clearing
    FAILED --> [*]
    VOIDED --> [*]
    REFUNDED --> [*]

    state CAPTURED {
        [*] --> Pending_clearing
        Pending_clearing --> Settled: clearing batch (cards T+1)
        [*] --> Settled: Bangla QR (immediate)
    }
```

A decline is stored as `FAILED` with the ISO 8583 response code, so "declined" in the app and portal always means `FAILED` with a non-`00` code. **Pending clearing** and **Settled** are not separate states: they come from whether the sale is linked to a settlement record, so the status shown can never disagree with the payout. Partial refunds are separate `REFUND` transactions; the original moves to `REFUNDED` only when nothing is left to refund.

The allowed transitions are enforced in one place, `packages/shared-types/src/state-machine.ts`, and checked in the database.

## 3. Card or wallet tap, end to end

```mermaid
sequenceDiagram
    autonumber
    actor C as Customer
    participant A as SoftPOS app
    participant K as Kernel (MPoC)
    participant B as NorthPay backend
    participant S as Switch / issuer
    participant L as Ledger

    A->>K: readCard(amount, CVM limit ৳5,000)
    C->>K: taps card / phone (13.56 MHz)
    K-->>A: masked PAN, token, AID, TVR, CVM, ARQC + UN, encrypted blob
    alt physical card above CVM limit
        A->>C: randomised PIN-on-Glass
        C->>A: PIN (encrypted inside the kernel)
    else wallet (Apple / Google / Samsung Pay)
        Note over C,K: CDCVM already done on the phone, no PIN
    end
    A->>B: POST /v1/terminal/sales (device-signed, Idempotency key)
    B->>B: signature, JWT, attestation fresh, terminal not killed
    B->>B: ARQC nonce unused? velocity OK? CVM OK?
    B->>S: authorise via VisaNet / Banknet / UnionPay / NPSB
    S-->>B: 00 + RRN + auth code (or decline code)
    B->>L: capture journal (merchant payable, MDR, VAT, interchange, scheme fee)
    B-->>A: CAPTURED, RRN, auth code, fees
    A->>C: tick, haptic, receipt (SMS / WhatsApp / email / QR)
```

Routing is by AID and BIN: Visa (`A000000003…`) goes to VisaNet, Mastercard (`A000000004…`) to Banknet, UnionPay (`A000000333…`) to UnionPay Network, and TakaPay to NPSB. A wallet keeps its card network and records the wallet separately (`walletType`). See `switchRailFor` in `packages/shared-types/src/enums.ts`.

## 4. Bangla QR, end to end

```mermaid
sequenceDiagram
    autonumber
    participant A as SoftPOS app
    participant B as NorthPay backend
    participant N as NPSB
    actor P as Payer (bKash / Nagad / bank app)
    participant L as Ledger

    A->>B: POST /v1/terminal/sales {rail: BANGLA_QR}
    B-->>A: EMVCo MPM payload (GUID bd.org.bb.npsb, CRC16-CCITT), reference, 5 min expiry
    A->>P: dynamic QR on screen
    P->>N: scans and pays
    N-->>B: credit notification
    loop every 3 s until PAID / EXPIRED
        A->>B: GET /transactions/:id/tsi
        B->>N: Transaction Status Inquiry
        N-->>B: PAID + RRN
    end
    B->>L: capture + immediate settlement journals
    B->>B: flag incentive if amount ≤ ৳2,000
    B-->>A: PAID
```

Bangla QR carries zero MDR by default (configurable per merchant) and settles immediately. Payments of ৳2,000 or less are flagged for the Bangladesh Bank incentive (0.10% to the acquirer, 0.20% to the issuer), which the admin console tracks under **Clearing**.

## 5. Clearing and settlement

```mermaid
flowchart LR
    A[Captured card sales<br/>for a business date] --> B{Group by<br/>merchant}
    B --> C["Per sale:<br/>MDR = gross × merchant rate<br/>VAT = 15% of MDR<br/>interchange + scheme fee by switch<br/>margin = MDR − interchange − scheme fee"]
    C --> D[Net refunds<br/>in the same window]
    D --> E[Settlement record<br/>gross − refunds − MDR − VAT]
    E --> F[BEFTN payout<br/>to merchant bank]
    F --> G[(Ledger journals<br/>debits = credits)]
```

| Switch | Merchant MDR (default) | Interchange (issuer) | Scheme / switch fee |
|---|---|---|---|
| VisaNet | 1.30% | 0.80% | 0.15% |
| Mastercard Banknet | 1.30% | 0.80% | 0.15% |
| UnionPay Network | 1.30% | 0.80% | 0.15% |
| NPSB (TakaPay) | 0.90% | 0.50% | 0.05% |
| NPSB (Bangla QR) | 0% | none (zero IRF) | none |

All fees are in integer poisha with half-up rounding (`computeFees` / `computeClearing` in `packages/shared-types/src/fees.ts`). VAT is 15% of the fee, not of the sale.

Every money movement is a `Journal` of `LedgerEntry` rows that must balance. Each journal has an idempotency key such as `capture:<txnId>`, so the same event can never be posted twice. `GET /v1/admin/ledger/trial-balance` proves debits equal credits.

Clearing runs from the admin console (**Run Clearing Batch**) or `POST /v1/admin/clearing/run {businessDate}`. Running it twice for the same date does nothing the second time.

## 6. Security controls by layer

| Threat | Control | Where |
|---|---|---|
| Card data leaking | Kernel returns masked PAN + token only; request schemas reject card-like fields; logs scrub card-number patterns on both sides | `core/nfc/kernel`, `shared-types/src/pci.ts`, `backend/src/app.ts`, `core/common/log/SecureLog.kt` |
| Stolen or cloned phone | Every request signed with a Keystore EC P-256 key bound at activation; admin kill switch rejects the next request | `core/security/signing`, `backend/src/auth/device-signature.ts` |
| Rooted or tampered device | `DeviceIntegrityGuard` (root, Magisk, Frida, debugger, emulator, unlocked bootloader) + Play Integrity verdict checked by the server, at most 24 h old | `core/security/integrity`, `backend/src/attestation` |
| Replayed cryptogram | ARQC + unpredictable number hashed into a single-use nonce; reuse → 409 `REPLAY_DETECTED` | `services/transactions.ts` |
| Card testing / fraud bursts | Per-terminal tap rate and duplicate-card window in Redis → decline 59 | `velocityBreach` |
| Double charge on retry | `Idempotency-Key` per sale returns the stored result | `services/transactions.ts` |
| Screen capture / overlay | `FLAG_SECURE`, `filterTouchesWhenObscured` on payment and PIN screens | `MainActivity.kt`, `TapToPayScreen.kt` |
| Man-in-the-middle | TLS pinning with primary + backup pins (release) | `core/security/tls/TlsPinningConfig.kt` |
| Uncertified kernel in production | `KernelPolicy` refuses a non-certified kernel in a release build | `core/nfc/kernel/KernelPolicy.kt` |
| Stolen portal password | Two-step sign-in: authenticator app (TOTP) for admins, SMS code for merchants; the session JWT carries `mfa: true` and the guards refuse one without it; 15-minute lockout after 10 wrong passwords or codes | `backend/src/services/auth.ts`, `backend/src/auth/totp.ts`, `backend/src/auth/guards.ts` |
| Personal data at rest | NID and bank account AES-256-GCM encrypted, only last 4 / masked returned | `backend/src/lib/crypto.ts` |

## 7. Repository map

The spec's suggested layout groups the backend into `modules/*`. The code uses the equivalent flat structure below (see [SPEC_AUDIT.md](SPEC_AUDIT.md) for every mapping).

| Spec module | Code |
|---|---|
| `auth` | `backend/src/auth`, `services/auth.ts`, `services/terminals.ts`, `attestation/` |
| `payments` | `services/transactions.ts` |
| `switch` | `acquirer/types.ts` (`AcquirerSwitchAdapter`), `acquirer/sandbox.ts`, `acquirer/iso8583.ts` |
| `bangla-qr` | `qr/emvco.ts`, TSI in `routes/terminal.ts` |
| `clearing`, `settlements` | `services/settlement.ts`, `services/pricing.ts`, `services/payout.ts` |
| `ledger` | `ledger/ledger.ts`, `ledger/accounts.ts` |
| `receipts` | `notifications/receipts.ts`, `services/notifications.ts` |
| `catalog` | `services/catalog.ts` |
| `disputes`, `admin` | `services/reporting.ts`, `services/merchants.ts`, `routes/admin.ts` |
| Android `core/emv` | `core/nfc/emv` + `core/nfc/kernel` |
| Android `feature/taptopay`, `banglaqr` | `feature/pos` |
| Android `feature/transactions` | `feature/history` |

Shared rules used by both the backend and the portal live in `packages/shared-types`: enums, money, fees, PCI guards, the state machine and the API schemas. The Android app mirrors the same enums in `core/model`.
