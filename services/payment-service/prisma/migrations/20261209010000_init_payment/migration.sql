BEGIN;

-- CreateEnum
CREATE TYPE "PaymentProvider" AS ENUM ('VNPAY');

-- CreateEnum
CREATE TYPE "PaymentTransactionStatus" AS ENUM ('PENDING_CONFIRMATION', 'SUCCEEDED', 'FAILED', 'CANCELED', 'EXPIRED');

-- CreateTable
CREATE TABLE "PaymentTransaction" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "provider" "PaymentProvider" NOT NULL,
    "reference" VARCHAR(100) NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "PaymentTransactionStatus" NOT NULL DEFAULT 'PENDING_CONFIRMATION',
    "providerTransactionId" VARCHAR(15),
    "providerResponseCode" VARCHAR(2),
    "providerTransactionStatus" VARCHAR(2),
    "bankCode" VARCHAR(20),
    "providerPaidAt" TIMESTAMP(3),
    "orderSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PaymentTransaction_reference_key" ON "PaymentTransaction"("reference");

-- CreateIndex
CREATE INDEX "PaymentTransaction_order_history_idx" ON "PaymentTransaction"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "PaymentTransaction_status_expiry_idx" ON "PaymentTransaction"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentTransaction_provider_transaction_key" ON "PaymentTransaction"("provider", "providerTransactionId");

-- Preserve the VNPay invariants from the monolith within Payment's database.
ALTER TABLE "PaymentTransaction"
    ADD CONSTRAINT "PaymentTransaction_amount_check" CHECK ("amount" > 0),
    ADD CONSTRAINT "PaymentTransaction_reference_check" CHECK ("reference" ~ '^[A-Za-z0-9]{1,100}$'),
    ADD CONSTRAINT "PaymentTransaction_expiry_check" CHECK ("expiresAt" > "createdAt");

COMMIT;
