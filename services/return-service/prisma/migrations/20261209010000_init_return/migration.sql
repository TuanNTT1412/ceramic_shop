BEGIN;

-- CreateEnum
CREATE TYPE "ReturnStatus" AS ENUM ('DRAFT_INSPECTING', 'CANCELLED_BY_CUSTOMER', 'TICKET_SUBMITTED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ReturnReason" AS ENUM ('DAMAGED_IN_TRANSIT', 'DEFECTIVE_PRODUCT', 'WRONG_ITEM', 'NOT_AS_DESCRIBED', 'OTHER');

-- CreateTable
CREATE TABLE "ReturnRequest" (
    "id" TEXT NOT NULL,
    "returnCode" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "orderDetailId" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "classification" TEXT,
    "unitPrice" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "subTotal" INTEGER NOT NULL,
    "aiProductCode" TEXT,
    "productImage" TEXT,
    "customerName" TEXT,
    "customerEmail" TEXT,
    "receiverName" TEXT,
    "receiverPhone" TEXT,
    "reason" "ReturnReason" NOT NULL,
    "customerNote" TEXT,
    "status" "ReturnStatus" NOT NULL DEFAULT 'DRAFT_INSPECTING',
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "adminNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReturnRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiInspection" (
    "id" TEXT NOT NULL,
    "returnRequestId" TEXT NOT NULL,
    "captureSessionId" TEXT,
    "capturedImages" JSONB,
    "aiDetectedDamage" BOOLEAN NOT NULL DEFAULT false,
    "aiDamageScore" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "aiDefectType" TEXT,
    "estimatedRefundAmount" INTEGER NOT NULL DEFAULT 0,
    "customerAgreedWithAi" BOOLEAN NOT NULL,
    "customerRejectReason" TEXT,
    "defectDetails" JSONB,
    "resultImages" JSONB,
    "inspectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiInspection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Refund" (
    "id" TEXT NOT NULL,
    "returnRequestId" TEXT NOT NULL,
    "refundAmount" INTEGER NOT NULL,
    "adminNote" TEXT,
    "performedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Refund_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReturnRequest_returnCode_key" ON "ReturnRequest"("returnCode");

-- CreateIndex
CREATE INDEX "ReturnRequest_customerId_createdAt_idx" ON "ReturnRequest"("customerId", "createdAt");

-- CreateIndex
CREATE INDEX "ReturnRequest_orderDetailId_status_idx" ON "ReturnRequest"("orderDetailId", "status");

-- CreateIndex
CREATE INDEX "ReturnRequest_orderId_createdAt_idx" ON "ReturnRequest"("orderId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AiInspection_returnRequestId_key" ON "AiInspection"("returnRequestId");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_returnRequestId_key" ON "Refund"("returnRequestId");

-- CreateIndex
CREATE INDEX "Refund_createdAt_idx" ON "Refund"("createdAt");

-- AddForeignKey
ALTER TABLE "AiInspection" ADD CONSTRAINT "AiInspection_returnRequestId_fkey" FOREIGN KEY ("returnRequestId") REFERENCES "ReturnRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_returnRequestId_fkey" FOREIGN KEY ("returnRequestId") REFERENCES "ReturnRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
