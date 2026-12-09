-- CreateEnum
CREATE TYPE "DeliveryType" AS ENUM ('PICKUP', 'SHIPPING');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('COD', 'PAYOS', 'VNPAY');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('UNPAID', 'PAID');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PENDING', 'PROCESSING', 'SHIPPING', 'READY_FOR_PICKUP', 'COMPLETED', 'CANCELED');

-- CreateEnum
CREATE TYPE "ShippingProvider" AS ENUM ('GHTK', 'VTP', 'VNPOST', 'AHAMOVE');

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "receiverName" TEXT NOT NULL,
    "receiverPhone" TEXT NOT NULL,
    "deliveryType" "DeliveryType" NOT NULL,
    "deliveryAddress" TEXT,
    "shippingFee" INTEGER NOT NULL DEFAULT 0,
    "totalAmount" INTEGER NOT NULL,
    "paymentMethod" "PaymentMethod" NOT NULL,
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "paidAt" TIMESTAMP(3),
    "paymentExpiresAt" TIMESTAMP(3),
    "orderStatus" "OrderStatus" NOT NULL DEFAULT 'PENDING',
    "shippingProvider" "ShippingProvider",
    "trackingCode" TEXT,
    "cancelReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "shippedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "canceledAt" TIMESTAMP(3),
    "checkoutClaimId" TEXT,
    "cartFinalizedAt" TIMESTAMP(3),
    "cartRetryAt" TIMESTAMP(3),
    "paidTransactionId" TEXT,
    "paymentRequiresReview" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderDetail" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "classification" TEXT,
    "unitPrice" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "subTotal" INTEGER NOT NULL,

    CONSTRAINT "OrderDetail_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryStock" (
    "variantId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "catalogVersion" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "InventoryStock_pkey" PRIMARY KEY ("variantId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Order_orderCode_key" ON "Order"("orderCode");

-- CreateIndex
CREATE UNIQUE INDEX "Order_checkoutClaimId_key" ON "Order"("checkoutClaimId");

-- CreateIndex
CREATE UNIQUE INDEX "Order_paidTransactionId_key" ON "Order"("paidTransactionId");

-- CreateIndex
CREATE INDEX "Order_payment_expiry_idx" ON "Order"("paymentMethod", "paymentStatus", "paymentExpiresAt");

-- CreateIndex
CREATE INDEX "Order_cartFinalizedAt_cartRetryAt_idx" ON "Order"("cartFinalizedAt", "cartRetryAt");

-- AddForeignKey
ALTER TABLE "OrderDetail" ADD CONSTRAINT "OrderDetail_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "InventoryStock"
    ADD CONSTRAINT "InventoryStock_quantity_check" CHECK ("quantity" >= 0),
    ADD CONSTRAINT "InventoryStock_catalog_version_check" CHECK ("catalogVersion" >= 0);

ALTER TABLE "Order"
    ADD CONSTRAINT "Order_vnpay_deadline_check" CHECK (
        ("paymentMethod" = 'VNPAY' AND "paymentExpiresAt" IS NOT NULL
            AND "paymentExpiresAt" = "createdAt" + INTERVAL '30 minutes')
        OR ("paymentMethod" <> 'VNPAY' AND "paymentExpiresAt" IS NULL)
    ),
    ADD CONSTRAINT "Order_vnpay_payment_state_check" CHECK (
        "paymentMethod" <> 'VNPAY'
        OR ("paymentStatus" = 'UNPAID' AND "paidAt" IS NULL)
        OR ("paymentStatus" = 'PAID' AND "paidAt" IS NOT NULL AND "orderStatus" <> 'CANCELED')
    );

