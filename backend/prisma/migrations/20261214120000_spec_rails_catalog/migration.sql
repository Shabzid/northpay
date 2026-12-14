-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('NFC_CARD', 'NFC_WALLET', 'BANGLA_QR', 'CASH', 'PAYMENT_LINK');

-- CreateEnum
CREATE TYPE "SwitchRail" AS ENUM ('VISA_NET', 'MASTERCARD_BANKNET', 'UNIONPAY_NET', 'NPSB', 'CASH_LOCAL');

-- CreateEnum
CREATE TYPE "DisputeRail" AS ENUM ('CARD_CHARGEBACK', 'BANGLA_QR_NPSB');

-- AlterEnum
ALTER TYPE "MerchantStatus" ADD VALUE 'INFO_REQUESTED';

-- AlterEnum
ALTER TYPE "PaymentRail" ADD VALUE 'CASH';

-- AlterEnum
ALTER TYPE "SettlementCycle" ADD VALUE 'NONE';

-- AlterTable
ALTER TABLE "Dispute" ADD COLUMN     "rail" "DisputeRail" NOT NULL DEFAULT 'CARD_CHARGEBACK';

-- AlterTable
ALTER TABLE "Merchant" ADD COLUMN     "infoRequestedReason" TEXT,
ADD COLUMN     "takapayMdrBps" INTEGER NOT NULL DEFAULT 90;

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "arqcNonce" VARCHAR(64),
ADD COLUMN     "interchangePoisha" BIGINT,
ADD COLUMN     "paymentLinkNote" VARCHAR(120),
ADD COLUMN     "paymentMethod" "PaymentMethod",
ADD COLUMN     "qrIncentiveEligible" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "schemeFeePoisha" BIGINT,
ADD COLUMN     "switchRail" "SwitchRail";

-- Backfill: derive the payment method and switch rail of existing rows, then enforce NOT NULL.
UPDATE "Transaction" SET "paymentMethod" = CASE
    WHEN "rail" = 'BANGLA_QR' THEN 'BANGLA_QR'::"PaymentMethod"
    WHEN "walletType" IS NOT NULL THEN 'NFC_WALLET'::"PaymentMethod"
    ELSE 'NFC_CARD'::"PaymentMethod" END;
UPDATE "Transaction" SET "switchRail" = CASE
    WHEN "rail" = 'BANGLA_QR' OR "scheme" = 'TAKAPAY' THEN 'NPSB'::"SwitchRail"
    WHEN "scheme" = 'MASTERCARD' THEN 'MASTERCARD_BANKNET'::"SwitchRail"
    WHEN "scheme" = 'UNIONPAY' THEN 'UNIONPAY_NET'::"SwitchRail"
    ELSE 'VISA_NET'::"SwitchRail" END;
ALTER TABLE "Transaction" ALTER COLUMN "paymentMethod" SET NOT NULL;

-- CreateTable
CREATE TABLE "CatalogItem" (
    "id" UUID NOT NULL,
    "merchantId" UUID NOT NULL,
    "nameEn" VARCHAR(80) NOT NULL,
    "nameBn" VARCHAR(80),
    "pricePaisa" BIGINT NOT NULL,
    "category" VARCHAR(40),
    "vatBps" INTEGER NOT NULL DEFAULT 0,
    "tileColorHex" VARCHAR(7),
    "imageUrl" VARCHAR(500),
    "isFavorite" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CatalogItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CatalogItem_merchantId_active_idx" ON "CatalogItem"("merchantId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_arqcNonce_key" ON "Transaction"("arqcNonce");

-- CreateIndex
CREATE INDEX "Transaction_terminalId_initiatedAt_idx" ON "Transaction"("terminalId", "initiatedAt");

-- AddForeignKey
ALTER TABLE "CatalogItem" ADD CONSTRAINT "CatalogItem_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

