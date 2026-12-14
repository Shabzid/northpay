# NorthPay Security

How NorthPay protects card data, merchant data and money movement, for banks, investors
and security reviewers. Technical detail: [ARCHITECTURE.md](ARCHITECTURE.md#6-security-controls-by-layer)
and [BD_COMPLIANCE_CHECKLIST.md](BD_COMPLIANCE_CHECKLIST.md).

> **Stage:** sandbox. Controls below are built and tested in sandbox; production hardening
> (KMS / HSM keys, penetration test, MPoC certification) is on the [roadmap](ROADMAP.md).

## 1. Threat model summary

| Threat | Main controls |
|---|---|
| Card data theft (PAN, Track 2, CVV, PIN) | Card data never leaves the certified kernel boundary; nothing card-like can be stored or logged |
| Tampered or cloned phone acting as a terminal | Keystore-signed requests, device binding, Play Integrity attestation, remote kill switch |
| Replayed or forged transactions | ARQC replay protection, request signatures, velocity rules |
| Stolen portal password | Two-step sign-in (MFA), lockouts, audit log |
| Insider misuse | Role-based access, MFA resets only by another admin, append-only audit log |
| Ledger manipulation | Double-entry ledger with database-level balance guards; append-only transaction events |
| Fraudulent merchants | eKYC review queue, per-merchant limits, velocity alerts, dispute tooling |

## 2. PCI scope reduction

- All card reading sits behind the `SoftPosKernelAdapter` boundary. In production this is a
  **PCI MPoC-certified SDK**; the app, backend and portal only see a masked PAN (first 6 /
  last 4), a token and the ARQC.
- Request schemas reject card-like fields at any depth (`noRawCardData`); logs scrub
  card-number patterns; database tests prove no column can hold PAN, Track 2, CVV or PIN.
- Online PIN entry is routed to the certified kernel; policy refuses a release kernel that
  leaves PIN entry to the app.

Integration guide: [MPOC_INTEGRATION_GUIDE.md](MPOC_INTEGRATION_GUIDE.md).

## 3. Data protection

| Data | Protection | Where in code |
|---|---|---|
| NID, bank account numbers | AES-256-GCM field encryption | `backend/src/lib/crypto.ts` |
| Passwords | scrypt hashing | `backend/src/lib/crypto.ts` |
| Card identifiers | HMAC-SHA256 tokenisation; masked PAN only | `backend/src/lib/crypto.ts` |
| TOTP secrets, recovery codes | Encrypted secret; recovery codes stored as hashes | `backend/src/auth/totp.ts` |
| Money | Integer poisha; double-entry ledger | `packages/shared-types`, Prisma schema |

## 4. Authentication and MFA

- **Admins:** password, then an authenticator-app code (TOTP, RFC 6238), with forced
  enrolment and 10 one-time recovery codes.
- **Merchants:** password, then a 6-digit SMS code to the registered mobile.
- No session is issued before the second factor; sessions without it are refused.
- Lockout after 10 wrong passwords or codes in 15 minutes; TOTP codes cannot be reused.
- **Terminals:** device-bound keys in the Android Keystore sign every request.

## 5. Device integrity (Android)

Play Integrity attestation, device binding, remote kill / suspend / resume, `FLAG_SECURE`,
TLS certificate pinning and an integrity guard.

## 6. Audit logs

`AuditLog` records admin and merchant logins, MFA enrolment, recovery-code use, MFA resets,
lockouts, merchant reviews, MDR / CVM changes, terminal lifecycle actions and disputes.
Transaction events are append-only.

## 7. Incident response (outline)

1. **Detect** — velocity alerts, attestation failures, audit-log anomalies, bank or scheme reports.
2. **Contain** — kill or suspend terminals; lock accounts; revoke keys.
3. **Notify** — the sponsor bank immediately; Bangladesh Bank and schemes through the bank
   within their required timelines; affected merchants.
4. **Recover** — rotate keys, restore service, reconcile the ledger against the bank.
5. **Review** — written post-incident report and fixes within 10 working days.

A full incident-response runbook is a pre-launch item ([DATA-ROOM.md](DATA-ROOM.md)).

## 8. Secrets in this repository

- No production secrets are ever committed. `.env` files are git-ignored; `.env.example`
  holds sandbox placeholders only.
- Sandbox-only shortcuts (`SANDBOX_FIXED_OTP`) are refused by the server in production.
- Production keys go to a KMS / HSM before launch.

## 9. Responsible disclosure

Report security issues privately to **abusamet10@gmail.com** (subject "NorthPay security").
Please do not open public issues for vulnerabilities. We aim to acknowledge reports within
3 working days.

---

**Contact** — **Abu Samet Ibna Haque**, Founder · abusamet10@gmail.com · +880 1761-617876 (phone / WhatsApp) · Dhaka, Bangladesh · LinkedIn: https://www.linkedin.com/company/northpay-bd/

<sub>**Disclaimer.** NorthPay is at sandbox / demo stage. It processes no real money and has no live revenue, live merchants or signed bank partner. Live payments are subject to Bangladesh Bank licensing and a licensed acquiring (sponsor) bank partner. Projections are illustrative, not actuals. Market sources: [SOURCES.md](SOURCES.md).</sub>
