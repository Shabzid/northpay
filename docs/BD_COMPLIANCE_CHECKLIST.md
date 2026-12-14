# Bangladesh compliance checklist

This checklist links what the regulators, card schemes and PCI expect to what NorthPay does today. It is meant for the compliance officer, the sponsor bank and the engineers preparing a launch.

> This is an engineering checklist, not legal advice. Regulations and scheme rules change. Before launch, confirm every item against the current versions with your sponsor bank, Bangladesh Bank Payment Systems Department (PSD) and the card schemes.

**Status key**

- ✅ **Built**: implemented and tested in this repository.
- ⚙️ **Go-live config**: supported in code. Someone must set or obtain it for production (keys, certificates, approvals).
- ⬜ **Open**: not done yet. Needs engineering work or a business / legal action.

## 1. Licensing and scheme participation

| Requirement | NorthPay | Status |
|---|---|---|
| Operate under a Bangladesh Bank licence (PSO / PSP) or as a technology partner of a licensed acquiring bank | NorthPay is built as the acquirer's SoftPOS platform. The licence, or the bank partnership, is a business prerequisite. | ⬜ Open (business) |
| Acquirer membership / sponsorship with Visa, Mastercard and UnionPay | `AcquirerSwitchAdapter` routes to each network; production needs the acquiring bank's host connection | ⚙️ Go-live config |
| NPSB participation for TakaPay and Bangla QR | NPSB routing, TSI and immediate QR settlement modelled; production needs the bank's NPSB connection and an acquirer ID (`BANGLA_QR_ACQUIRER_ID`) | ⚙️ Go-live config |
| Scheme SoftPOS / Tap-to-Phone programme registration | Requires a PCI MPoC-certified kernel; see [MPOC_INTEGRATION_GUIDE.md](MPOC_INTEGRATION_GUIDE.md) | ⬜ Open (vendor SDK + scheme approval) |

## 2. Card data security (PCI DSS / PCI MPoC)

| Requirement | NorthPay | Status |
|---|---|---|
| Never store PAN, Track 2, PIN or CVV / CVC | All card reading sits behind `SoftPosKernelAdapter`. The phone, backend and portal only see a masked PAN (first 6 / last 4) and a token. Request schemas reject card-like fields (`noRawCardData`), and DB tests check that no column can hold them (`schema-pci.test.ts`). | ✅ Built |
| No card data in logs | Backend logger redacts secrets by path and scrubs card-number patterns (`app.ts`, `redactCardData`); Android `SecureLog` and `CardDataGuard` do the same | ✅ Built |
| ISO 8583 never carries clear card data from NorthPay | DE 2, 14, 35, 45 and 52 are never produced (`FORBIDDEN_DATA_ELEMENTS`, `iso8583.test.ts`) | ✅ Built |
| PIN entered only in a certified, isolated component | Release builds refuse any kernel that lets the app take the PIN (`KernelPolicy`, `KernelPolicyTest`); the sandbox pad wipes digits and never transmits them | ✅ Built (enforcement) · ⬜ Open (certified SDK) |
| PCI MPoC-certified kernel and attestation / monitoring backend | Release builds refuse an uncertified kernel; vendor SDK not yet integrated | ⬜ Open |
| Replay protection on cryptograms | ARQC + unpredictable number used once; replay → 409 `REPLAY_DETECTED` (`api-spec.test.ts`) | ✅ Built |
| Keys in an HSM / KMS | `JWT_SECRET`, `PAN_TOKEN_HMAC_KEY`, `FIELD_ENCRYPTION_KEY`, `RECEIPT_SIGNING_KEY` read from env; production must load them from a KMS / HSM | ⚙️ Go-live config |
| PCI DSS assessment of the backend environment | Architecture keeps the backend out of clear card data, which reduces scope; an assessment is still required | ⬜ Open |

## 3. Device and application security

| Requirement | NorthPay | Status |
|---|---|---|
| Device attestation before payments | Play Integrity verdict checked server-side at activation and refreshed at least every 24 h (`ATTESTATION_MAX_AGE_HOURS`) | ✅ Built · ⚙️ `INTEGRITY_VERIFIER=google`, `ANDROID_CERT_DIGESTS` |
| Root / hook / debugger / emulator detection | `DeviceIntegrityGuard` blocks or warns on the tender screen | ✅ Built |
| Hardware-bound device identity | EC P-256 key in Android Keystore (StrongBox when available); every terminal request signed | ✅ Built |
| Remote kill switch | Admin **Kill** in the portal; the next request from that phone is rejected (`api-payments.test.ts`) | ✅ Built |
| Screen capture and overlay protection | `FLAG_SECURE`, `filterTouchesWhenObscured` on payment and PIN screens | ✅ Built |
| TLS certificate pinning | `TlsPinningConfig` needs a primary and a backup pin per host | ⚙️ Set `TLS_PINS` in the release build |
| Production server refuses sandbox settings | `NODE_ENV=production` fails to start with `SANDBOX_MODE`, `SANDBOX_FIXED_OTP` or the sandbox integrity verifier | ✅ Built |

## 4. Merchant onboarding (KYC / AML)

| Requirement | NorthPay | Status |
|---|---|---|
| Collect business name, trade licence, TIN / BIN, MCC, address and district | `Merchant` model and onboarding API | ✅ Built |
| Owner NID protected | AES-256-GCM encrypted, last 4 shown. The spec asked for a hash, but a hash can't be recovered for KYC retention, so the NID is encrypted instead. | ✅ Built |
| Settlement bank or MFS account with routing number, masked in responses | `SettlementAccount`, account number encrypted + masked | ✅ Built |
| Review workflow: approve, request info, reject, suspend, reinstate | Admin eKYC queue in the portal; every decision written to `AuditLog` | ✅ Built |
| e-KYC per BFIU guidelines (NID verification against the Election Commission, face match, risk grading) | Manual document review today; EC NID verification and face match not integrated | ⬜ Open |
| Sanctions / PEP screening at onboarding and periodically (Money Laundering Prevention Act) | Not integrated | ⬜ Open |
| Suspicious transaction monitoring and STR reporting to BFIU | Velocity rules and alerts exist (decline 59, admin alerts); case management and STR filing not built | ⬜ Open |
| KYC record retention for the required period after the relationship ends | Merchants are never hard-deleted; a formal retention / archival policy is not defined | ⬜ Open |

## 5. Payments, fees and tax

| Requirement | NorthPay | Status |
|---|---|---|
| Amounts in BDT (ISO 4217 `050`) as integer poisha | Everywhere: DB `BigInt`, API integers, `formatBDT` with Indian grouping (`৳ 1,25,000.00`) | ✅ Built |
| Contactless CVM limit (default ৳5,000); PIN above it; CDCVM honoured for wallets | Per-merchant limit; physical card above limit without PIN declined 55; wallets with CDCVM approved (`pnpm simulate` steps 6–7) | ✅ Built |
| MDR within Bangladesh Bank / scheme caps | MDR configurable per merchant and per scheme (card 1.30%, TakaPay 0.90%, Bangla QR 0% by default) | ✅ Built · ⬜ Confirm caps |
| 15% VAT on the service fee (VAT and SD Act 2012), shown on statements | VAT computed on MDR, shown on receipts, settlements and statements | ✅ Built |
| VAT invoice in the NBR (Mushak) format | Statements show VAT, but there is no Mushak invoice | ⬜ Open |
| Bangla QR: interoperable EMVCo MPM with the NPSB GUID, CRC16-CCITT | `qr/emvco.ts` (`emvco.test.ts`); GUID `bd.org.bb.npsb` | ✅ Built · ⚙️ Confirm template tag with sponsor bank |
| Bangla QR zero IRF, immediate settlement, TSI | Modelled and tested | ✅ Built |
| Bangla QR incentive (≤ ৳2,000: 0.10% acquirer, 0.20% issuer) tracking for claims | Flag on each sale; tracker in admin **Clearing** | ✅ Built · ⬜ Claim file format |
| Card settlement T+1 via BEFTN | Clearing batch creates settlements and payouts; sandbox payout reference | ✅ Built · ⚙️ Bank BEFTN integration |
| Double-entry ledger that always balances | Journals with idempotency keys; trial balance endpoint; DB tests | ✅ Built |

## 6. Customer protection and disputes

| Requirement | NorthPay | Status |
|---|---|---|
| Receipt for every payment (amount, merchant, date, masked card, RRN, auth code) | SMS / WhatsApp / email / QR receipt, English and Bangla, signed public link | ✅ Built · ⚙️ SMS gateway |
| Refund and void | Void before clearing; full or partial refund after | ✅ Built |
| Chargebacks with scheme deadlines | Disputes with response deadline and SLA countdown in the portal | ✅ Built |
| Bangla QR complaints through the NPSB dispute process | Dispute rail `BANGLA_QR_NPSB`; TSI used to verify payment | ✅ Built · ⚙️ NPSB dispute interface |
| Bangla-language interface | Full EN / বাংলা on Android and portal; Bengali digits | ✅ Built |

## 7. Operations, access and audit

| Requirement | NorthPay | Status |
|---|---|---|
| Role-based admin access | Roles `ACQUIRER_ADMIN`, `OPERATIONS`, `RISK`, `SUPPORT`; risky actions limited by role | ✅ Built |
| Audit trail of admin actions | `AuditLog` for admin and merchant logins, MFA enrolment, recovery-code use, MFA resets and lockouts, merchant registration and review decisions, MDR / CVM changes, terminal issue / activation / kill / suspend / resume, and disputes. Clearing and settlement runs, and portal refunds / voids, are recorded on the transactions and ledger but not yet in `AuditLog`. | ✅ Built · ⬜ Extend to clearing runs |
| Strong passwords stored safely | scrypt hashing; short-lived JWTs (admin 8 h, merchant 12 h) | ✅ Built |
| Multi-factor authentication and lockout for admin and merchant logins (BB ICT Security Guideline) | Two-step sign-in for both portals: admins use an authenticator app (TOTP, RFC 6238), enrolled at first sign-in, with 10 hashed one-time recovery codes; merchants get a 6-digit SMS code on the registered mobile. The session is only issued after the second factor, and older sessions without it are refused. Lockout: 10 wrong passwords or 10 wrong codes in 15 minutes lock the account for 15 minutes; 5 wrong codes use up one sign-in attempt; a TOTP code cannot be reused. An `ACQUIRER_ADMIN` can reset another admin's authenticator (lost phone), never their own; resets are audited. | ✅ Built · ⚙️ SMS gateway (sandbox prints codes) |
| OTP controls | 5-minute expiry, rate-limited, stored hashed | ✅ Built |
| Data hosting location and backups per Bangladesh Bank requirements | Deployment decision | ⬜ Open (infra) |
| Personal-data handling under the data-protection law in force at launch (consent, purpose, access requests) | Data minimised (masked / encrypted); no privacy notice or data-subject request flow | ⬜ Open |
| Incident response and breach notification to Bangladesh Bank and the schemes | Not documented | ⬜ Open |
| Penetration test and secure code review before launch | Not done | ⬜ Open |

## 8. Before you switch on production

1. Integrate and certify the MPoC SDK ([guide](MPOC_INTEGRATION_GUIDE.md)), and get scheme approval for the SoftPOS programme.
2. Connect the acquiring bank host (ISO 8583 / REST), NPSB and BEFTN. Implement `AcquirerSwitchAdapter` for that host.
3. Set production config:
   - `NODE_ENV=production`, `SANDBOX_MODE=false`;
   - `INTEGRITY_VERIFIER=google`, `ANDROID_CERT_DIGESTS`;
   - all keys loaded from KMS / HSM;
   - `TLS_PINS` and `API_BASE_URL` in the release app.
4. Close the ⬜ items marked Open above, at least:
   - e-KYC with EC NID verification;
   - sanctions / PEP screening;
   - STR workflow;
   - data-retention policy;
   - incident response;
   - penetration test.
5. Re-run `pnpm test`, `./gradlew testDebugUnitTest`, and the end-to-end `pnpm --filter @northpay/backend simulate` against the staging host.
