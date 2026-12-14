-- CreateEnum
CREATE TYPE "MerchantStatus" AS ENUM ('PENDING', 'APPROVED', 'SUSPENDED', 'REJECTED');

-- CreateEnum
CREATE TYPE "TerminalStatus" AS ENUM ('PENDING_ACTIVATION', 'ACTIVE', 'SUSPENDED', 'KILLED');

-- CreateEnum
CREATE TYPE "AttestationStatus" AS ENUM ('UNKNOWN', 'PASS', 'FAIL');

-- CreateEnum
CREATE TYPE "TxnState" AS ENUM ('INITIATED', 'AUTHORIZED', 'CAPTURED', 'VOIDED', 'REFUNDED', 'FAILED');

-- CreateEnum
CREATE TYPE "TxnType" AS ENUM ('SALE', 'REFUND');

-- CreateEnum
CREATE TYPE "PaymentRail" AS ENUM ('CONTACTLESS', 'BANGLA_QR');

-- CreateEnum
CREATE TYPE "CardScheme" AS ENUM ('VISA', 'MASTERCARD', 'UNIONPAY', 'TAKAPAY', 'AMEX', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "WalletType" AS ENUM ('GOOGLE_PAY', 'APPLE_PAY', 'SAMSUNG_PAY');

-- CreateEnum
CREATE TYPE "CvmMethod" AS ENUM ('NO_CVM', 'ONLINE_PIN', 'CDCVM', 'SIGNATURE');

-- CreateEnum
CREATE TYPE "SettlementCycle" AS ENUM ('IMMEDIATE', 'T_PLUS_1');

-- CreateEnum
CREATE TYPE "SettlementStatus" AS ENUM ('PENDING', 'PROCESSING', 'PAID', 'FAILED');

-- CreateEnum
CREATE TYPE "SettlementAccountType" AS ENUM ('BANK', 'MFS');

-- CreateEnum
CREATE TYPE "MfsProvider" AS ENUM ('BKASH', 'NAGAD', 'ROCKET', 'UPAY', 'TAP');

-- CreateEnum
CREATE TYPE "DisputeStatus" AS ENUM ('OPEN', 'MERCHANT_RESPONDED', 'WON', 'LOST', 'CLOSED');

-- CreateEnum
CREATE TYPE "LedgerAccountType" AS ENUM ('ASSET', 'LIABILITY', 'REVENUE', 'EXPENSE', 'EQUITY');

-- CreateEnum
CREATE TYPE "LedgerDirection" AS ENUM ('DEBIT', 'CREDIT');

-- CreateEnum
CREATE TYPE "JournalKind" AS ENUM ('SALE_CAPTURE', 'SALE_VOID', 'REFUND', 'SETTLEMENT_PAYOUT', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "OtpPurpose" AS ENUM ('TERMINAL_ACTIVATION', 'MERCHANT_LOGIN');

-- CreateEnum
CREATE TYPE "AdminRole" AS ENUM ('ACQUIRER_ADMIN', 'OPERATIONS', 'RISK', 'SUPPORT');

-- CreateEnum
CREATE TYPE "MerchantUserRole" AS ENUM ('OWNER', 'MANAGER', 'CASHIER');

-- CreateTable
CREATE TABLE "Merchant" (
    "id" UUID NOT NULL,
    "mid" VARCHAR(15) NOT NULL,
    "status" "MerchantStatus" NOT NULL DEFAULT 'PENDING',
    "legalName" VARCHAR(140) NOT NULL,
    "tradeName" VARCHAR(25) NOT NULL,
    "tradeLicenseNo" VARCHAR(40) NOT NULL,
    "tinNo" VARCHAR(12) NOT NULL,
    "binNo" VARCHAR(13),
    "ownerName" VARCHAR(100) NOT NULL,
    "ownerNidEncrypted" BYTEA NOT NULL,
    "ownerNidLast4" VARCHAR(4) NOT NULL,
    "mobile" VARCHAR(14) NOT NULL,
    "email" VARCHAR(254),
    "mcc" VARCHAR(4) NOT NULL,
    "addressLine" VARCHAR(200) NOT NULL,
    "city" VARCHAR(15) NOT NULL,
    "district" VARCHAR(40) NOT NULL,
    "postalCode" VARCHAR(4),
    "cardMdrBps" INTEGER NOT NULL DEFAULT 130,
    "qrMdrBps" INTEGER NOT NULL DEFAULT 0,
    "schemeMdrOverrides" JSONB,
    "cvmLimitPoisha" BIGINT NOT NULL DEFAULT 500000,
    "approvedAt" TIMESTAMP(3),
    "approvedById" UUID,
    "rejectionReason" TEXT,
    "suspendedAt" TIMESTAMP(3),
    "suspendedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Merchant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SettlementAccount" (
    "id" UUID NOT NULL,
    "merchantId" UUID NOT NULL,
    "type" "SettlementAccountType" NOT NULL,
    "accountName" VARCHAR(100) NOT NULL,
    "bankName" VARCHAR(100),
    "branchName" VARCHAR(100),
    "routingNumber" VARCHAR(9),
    "mfsProvider" "MfsProvider",
    "accountNumberEncrypted" BYTEA NOT NULL,
    "accountNumberMasked" VARCHAR(24) NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT true,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SettlementAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MerchantUser" (
    "id" UUID NOT NULL,
    "merchantId" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "mobile" VARCHAR(14) NOT NULL,
    "email" VARCHAR(254),
    "passwordHash" TEXT NOT NULL,
    "role" "MerchantUserRole" NOT NULL DEFAULT 'OWNER',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MerchantUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminUser" (
    "id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "AdminRole" NOT NULL DEFAULT 'OPERATIONS',
    "totpSecretEncrypted" BYTEA,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdminUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Terminal" (
    "id" UUID NOT NULL,
    "tid" VARCHAR(8) NOT NULL,
    "merchantId" UUID NOT NULL,
    "status" "TerminalStatus" NOT NULL DEFAULT 'PENDING_ACTIVATION',
    "label" VARCHAR(60),
    "activationCode" VARCHAR(8),
    "activationExpiresAt" TIMESTAMP(3),
    "activatedAt" TIMESTAMP(3),
    "deviceBindingHash" VARCHAR(64),
    "devicePublicKey" TEXT,
    "deviceModel" VARCHAR(80),
    "osVersion" VARCHAR(40),
    "appVersion" VARCHAR(40),
    "attestationStatus" "AttestationStatus" NOT NULL DEFAULT 'UNKNOWN',
    "attestationVerdict" JSONB,
    "lastAttestedAt" TIMESTAMP(3),
    "lastSeenAt" TIMESTAMP(3),
    "killedAt" TIMESTAMP(3),
    "killedReason" TEXT,
    "batchNumber" INTEGER NOT NULL DEFAULT 1,
    "stanCounter" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Terminal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OtpChallenge" (
    "id" UUID NOT NULL,
    "purpose" "OtpPurpose" NOT NULL,
    "target" VARCHAR(14) NOT NULL,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "terminalId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OtpChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Transaction" (
    "id" UUID NOT NULL,
    "type" "TxnType" NOT NULL DEFAULT 'SALE',
    "rail" "PaymentRail" NOT NULL,
    "state" "TxnState" NOT NULL DEFAULT 'INITIATED',
    "merchantId" UUID NOT NULL,
    "terminalId" UUID NOT NULL,
    "idempotencyKey" VARCHAR(128) NOT NULL,
    "requestHash" VARCHAR(64) NOT NULL,
    "amountPoisha" BIGINT NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT '050',
    "stan" VARCHAR(6),
    "rrn" VARCHAR(12),
    "authCode" VARCHAR(6),
    "responseCode" VARCHAR(3),
    "acquirerRef" VARCHAR(64),
    "batchNumber" INTEGER,
    "scheme" "CardScheme",
    "walletType" "WalletType",
    "maskedPan" VARCHAR(19),
    "panLast4" VARCHAR(4),
    "panToken" VARCHAR(128),
    "aid" VARCHAR(32),
    "applicationLabel" VARCHAR(16),
    "tvr" VARCHAR(10),
    "cvm" "CvmMethod",
    "qrPayload" TEXT,
    "qrReference" VARCHAR(25),
    "qrExpiresAt" TIMESTAMP(3),
    "qrPayerInstitution" VARCHAR(60),
    "originalTransactionId" UUID,
    "refundedAmountPoisha" BIGINT NOT NULL DEFAULT 0,
    "mdrBps" INTEGER,
    "vatBps" INTEGER,
    "feePoisha" BIGINT,
    "vatPoisha" BIGINT,
    "netPoisha" BIGINT,
    "settlementCycle" "SettlementCycle" NOT NULL,
    "settlementId" UUID,
    "failureReason" TEXT,
    "initiatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "authorizedAt" TIMESTAMP(3),
    "capturedAt" TIMESTAMP(3),
    "voidedAt" TIMESTAMP(3),
    "refundedAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Transaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TransactionEvent" (
    "id" UUID NOT NULL,
    "transactionId" UUID NOT NULL,
    "fromState" "TxnState",
    "toState" "TxnState" NOT NULL,
    "actor" VARCHAR(80) NOT NULL,
    "reason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TransactionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerAccount" (
    "id" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "type" "LedgerAccountType" NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT '050',
    "merchantId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Journal" (
    "id" UUID NOT NULL,
    "kind" "JournalKind" NOT NULL,
    "idempotencyKey" VARCHAR(128) NOT NULL,
    "description" VARCHAR(200) NOT NULL,
    "transactionId" UUID,
    "settlementId" UUID,
    "postedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Journal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerEntry" (
    "id" UUID NOT NULL,
    "journalId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "direction" "LedgerDirection" NOT NULL,
    "amountPoisha" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Settlement" (
    "id" UUID NOT NULL,
    "merchantId" UUID NOT NULL,
    "settlementAccountId" UUID NOT NULL,
    "cycle" "SettlementCycle" NOT NULL,
    "status" "SettlementStatus" NOT NULL DEFAULT 'PENDING',
    "businessDate" DATE NOT NULL,
    "txnCount" INTEGER NOT NULL,
    "grossPoisha" BIGINT NOT NULL,
    "refundPoisha" BIGINT NOT NULL DEFAULT 0,
    "feePoisha" BIGINT NOT NULL,
    "vatPoisha" BIGINT NOT NULL,
    "netPoisha" BIGINT NOT NULL,
    "payoutReference" VARCHAR(64),
    "paidAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Settlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dispute" (
    "id" UUID NOT NULL,
    "transactionId" UUID NOT NULL,
    "merchantId" UUID NOT NULL,
    "reasonCode" VARCHAR(10) NOT NULL,
    "reason" VARCHAR(200) NOT NULL,
    "status" "DisputeStatus" NOT NULL DEFAULT 'OPEN',
    "amountPoisha" BIGINT NOT NULL,
    "respondBy" TIMESTAMP(3) NOT NULL,
    "merchantResponse" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Dispute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "actor" VARCHAR(80) NOT NULL,
    "action" VARCHAR(80) NOT NULL,
    "entity" VARCHAR(40) NOT NULL,
    "entityId" VARCHAR(64),
    "metadata" JSONB,
    "ip" VARCHAR(45),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Merchant_mid_key" ON "Merchant"("mid");

-- CreateIndex
CREATE UNIQUE INDEX "Merchant_tradeLicenseNo_key" ON "Merchant"("tradeLicenseNo");

-- CreateIndex
CREATE INDEX "Merchant_status_idx" ON "Merchant"("status");

-- CreateIndex
CREATE INDEX "SettlementAccount_merchantId_idx" ON "SettlementAccount"("merchantId");

-- CreateIndex
CREATE UNIQUE INDEX "MerchantUser_mobile_key" ON "MerchantUser"("mobile");

-- CreateIndex
CREATE UNIQUE INDEX "MerchantUser_email_key" ON "MerchantUser"("email");

-- CreateIndex
CREATE UNIQUE INDEX "AdminUser_email_key" ON "AdminUser"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Terminal_tid_key" ON "Terminal"("tid");

-- CreateIndex
CREATE UNIQUE INDEX "Terminal_activationCode_key" ON "Terminal"("activationCode");

-- CreateIndex
CREATE UNIQUE INDEX "Terminal_deviceBindingHash_key" ON "Terminal"("deviceBindingHash");

-- CreateIndex
CREATE INDEX "Terminal_merchantId_idx" ON "Terminal"("merchantId");

-- CreateIndex
CREATE INDEX "Terminal_status_idx" ON "Terminal"("status");

-- CreateIndex
CREATE INDEX "OtpChallenge_target_purpose_idx" ON "OtpChallenge"("target", "purpose");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_qrReference_key" ON "Transaction"("qrReference");

-- CreateIndex
CREATE INDEX "Transaction_merchantId_initiatedAt_idx" ON "Transaction"("merchantId", "initiatedAt");

-- CreateIndex
CREATE INDEX "Transaction_state_idx" ON "Transaction"("state");

-- CreateIndex
CREATE INDEX "Transaction_settlementId_idx" ON "Transaction"("settlementId");

-- CreateIndex
CREATE INDEX "Transaction_rrn_idx" ON "Transaction"("rrn");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_terminalId_idempotencyKey_key" ON "Transaction"("terminalId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "TransactionEvent_transactionId_createdAt_idx" ON "TransactionEvent"("transactionId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerAccount_code_key" ON "LedgerAccount"("code");

-- CreateIndex
CREATE INDEX "LedgerAccount_merchantId_idx" ON "LedgerAccount"("merchantId");

-- CreateIndex
CREATE UNIQUE INDEX "Journal_idempotencyKey_key" ON "Journal"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Journal_transactionId_idx" ON "Journal"("transactionId");

-- CreateIndex
CREATE INDEX "Journal_settlementId_idx" ON "Journal"("settlementId");

-- CreateIndex
CREATE INDEX "LedgerEntry_accountId_createdAt_idx" ON "LedgerEntry"("accountId", "createdAt");

-- CreateIndex
CREATE INDEX "LedgerEntry_journalId_idx" ON "LedgerEntry"("journalId");

-- CreateIndex
CREATE INDEX "Settlement_merchantId_businessDate_idx" ON "Settlement"("merchantId", "businessDate");

-- CreateIndex
CREATE INDEX "Settlement_status_idx" ON "Settlement"("status");

-- CreateIndex
CREATE INDEX "Dispute_merchantId_status_idx" ON "Dispute"("merchantId", "status");

-- CreateIndex
CREATE INDEX "AuditLog_entity_entityId_idx" ON "AuditLog"("entity", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- AddForeignKey
ALTER TABLE "Merchant" ADD CONSTRAINT "Merchant_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementAccount" ADD CONSTRAINT "SettlementAccount_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MerchantUser" ADD CONSTRAINT "MerchantUser_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Terminal" ADD CONSTRAINT "Terminal_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OtpChallenge" ADD CONSTRAINT "OtpChallenge_terminalId_fkey" FOREIGN KEY ("terminalId") REFERENCES "Terminal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_terminalId_fkey" FOREIGN KEY ("terminalId") REFERENCES "Terminal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_originalTransactionId_fkey" FOREIGN KEY ("originalTransactionId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "Settlement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransactionEvent" ADD CONSTRAINT "TransactionEvent_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerAccount" ADD CONSTRAINT "LedgerAccount_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Journal" ADD CONSTRAINT "Journal_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Journal" ADD CONSTRAINT "Journal_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "Settlement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "Journal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "LedgerAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_settlementAccountId_fkey" FOREIGN KEY ("settlementAccountId") REFERENCES "SettlementAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispute" ADD CONSTRAINT "Dispute_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispute" ADD CONSTRAINT "Dispute_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ═════════════════════════════════════════════════════════════════════════════
-- Hand-written integrity guards (not expressible in Prisma schema).
-- These are the last line of defence for money and PCI invariants.
-- ═════════════════════════════════════════════════════════════════════════════

-- Money sanity
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "ledger_entry_amount_positive" CHECK ("amountPoisha" > 0);
ALTER TABLE "Transaction" ADD CONSTRAINT "txn_amount_positive" CHECK ("amountPoisha" > 0);
ALTER TABLE "Transaction" ADD CONSTRAINT "txn_refunded_within_amount"
  CHECK ("refundedAmountPoisha" >= 0 AND "refundedAmountPoisha" <= "amountPoisha");
ALTER TABLE "Transaction" ADD CONSTRAINT "txn_fee_conservation"
  CHECK ("netPoisha" IS NULL OR "feePoisha" + "vatPoisha" + "netPoisha" = "amountPoisha");
ALTER TABLE "Transaction" ADD CONSTRAINT "txn_refund_has_original"
  CHECK (("type" = 'REFUND') = ("originalTransactionId" IS NOT NULL));
ALTER TABLE "Settlement" ADD CONSTRAINT "settlement_conservation"
  CHECK ("grossPoisha" - "refundPoisha" - "feePoisha" - "vatPoisha" = "netPoisha");
ALTER TABLE "Merchant" ADD CONSTRAINT "merchant_mdr_range"
  CHECK ("cardMdrBps" BETWEEN 0 AND 10000 AND "qrMdrBps" BETWEEN 0 AND 10000);

-- PCI: maskedPan must be first-6/last-4 masked; panLast4 must be exactly 4 digits.
ALTER TABLE "Transaction" ADD CONSTRAINT "txn_masked_pan_format"
  CHECK ("maskedPan" IS NULL OR "maskedPan" ~ '^[0-9]{0,6}\*{3,13}[0-9]{4}$');
ALTER TABLE "Transaction" ADD CONSTRAINT "txn_pan_last4_format"
  CHECK ("panLast4" IS NULL OR "panLast4" ~ '^[0-9]{4}$');
ALTER TABLE "Transaction" ADD CONSTRAINT "txn_contactless_has_card"
  CHECK ("rail" <> 'CONTACTLESS' OR "type" = 'REFUND' OR "maskedPan" IS NOT NULL);

-- Double-entry: every journal must balance (sum debits = sum credits) and have >= 2 lines.
-- DEFERRABLE INITIALLY DEFERRED so all lines of a journal can be inserted in one DB transaction
-- and the check runs at COMMIT.
CREATE OR REPLACE FUNCTION northpay_assert_journal_balanced() RETURNS trigger AS $$
DECLARE
  dr BIGINT;
  cr BIGINT;
  n  INT;
BEGIN
  SELECT
    COALESCE(SUM(CASE WHEN "direction" = 'DEBIT'  THEN "amountPoisha" END), 0),
    COALESCE(SUM(CASE WHEN "direction" = 'CREDIT' THEN "amountPoisha" END), 0),
    COUNT(*)
  INTO dr, cr, n
  FROM "LedgerEntry" WHERE "journalId" = NEW."journalId";

  IF n < 2 OR dr <> cr THEN
    RAISE EXCEPTION 'Unbalanced journal %: debits=% credits=% lines=%', NEW."journalId", dr, cr, n
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "ledger_entry_journal_balanced"
  AFTER INSERT ON "LedgerEntry"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION northpay_assert_journal_balanced();

-- Immutability: ledger lines, journals and the transaction audit trail are append-only.
-- Corrections are made with reversing journals, never by editing history.
CREATE OR REPLACE FUNCTION northpay_forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% on % is forbidden: table is append-only', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "ledger_entry_immutable" BEFORE UPDATE OR DELETE ON "LedgerEntry"
  FOR EACH ROW EXECUTE FUNCTION northpay_forbid_mutation();
CREATE TRIGGER "journal_immutable" BEFORE UPDATE OR DELETE ON "Journal"
  FOR EACH ROW EXECUTE FUNCTION northpay_forbid_mutation();
CREATE TRIGGER "transaction_event_immutable" BEFORE UPDATE OR DELETE ON "TransactionEvent"
  FOR EACH ROW EXECUTE FUNCTION northpay_forbid_mutation();
CREATE TRIGGER "audit_log_immutable" BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION northpay_forbid_mutation();
