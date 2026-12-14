# NorthPay Security

## Principles
- **Card data never touches our systems.** All card handling sits behind the
  `SoftPosKernelAdapter` boundary; only masked PAN, token, ARQC, and encrypted
  blobs leave it. Schemas reject card-like fields at any depth, logs scrub
  card-number patterns, and tests enforce that the data model cannot hold PAN,
  Track 2, CVV, or PIN.
- **PIN belongs to the certified kernel.** Online PIN entry is routed to the
  MPoC-certified kernel; policy refuses a release kernel that leaves PIN entry
  to the app.

## Platform controls
- Device-signed terminal requests (Android Keystore), Play Integrity attestation,
  device binding, and a remote terminal kill switch.
- ARQC replay protection, velocity rules, CVM limits (PIN-on-Glass / CDCVM for wallets).
- AES-256-GCM field encryption for sensitive data (NID, account numbers),
  scrypt password hashing, HMAC PAN tokenisation.
- Two-step sign-in (MFA) for admin and merchant logins.
- Append-only transaction events and audit log; double-entry ledger must balance
  (database-level guards).
- Android: `FLAG_SECURE`, TLS pinning, integrity guard.

## Compliance path
- PCI MPoC certification via a certified kernel provider (see MPOC_INTEGRATION_GUIDE.md).
- Launch under a licensed acquirer / sponsor bank with Bangladesh Bank approval
  (see BD_COMPLIANCE_CHECKLIST.md).
- Production secrets in KMS/HSM — never in the repository. `.env.example`
  contains sandbox placeholders only.

## Reporting
Security issues: contact the founder directly — Abu Samet Ibna Haque, Founder — abusamet10@gmail.com · Phone/WhatsApp +880 1761-617876 · Dhaka, Bangladesh.
Please do not open public issues for vulnerabilities.
