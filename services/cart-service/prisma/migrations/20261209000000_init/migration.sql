-- CreateEnum
CREATE TYPE "CheckoutClaimStatus" AS ENUM ('OPEN', 'COMMITTED', 'RELEASED');

-- CreateTable
CREATE TABLE "Cart" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Cart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CartItem" (
    "id" TEXT NOT NULL,
    "cartId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "checkoutClaimId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CartItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CheckoutClaim" (
    "id" TEXT NOT NULL,
    "cartId" TEXT NOT NULL,
    "requestId" TEXT,
    "selection" JSONB NOT NULL,
    "items" JSONB NOT NULL,
    "status" "CheckoutClaimStatus" NOT NULL DEFAULT 'OPEN',
    "orderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "CheckoutClaim_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Cart_userId_key" ON "Cart"("userId");

-- CreateIndex
CREATE INDEX "CartItem_checkoutClaimId_idx" ON "CartItem"("checkoutClaimId");

-- CreateIndex
CREATE UNIQUE INDEX "CartItem_cartId_variantId_key" ON "CartItem"("cartId", "variantId");

-- CreateIndex
CREATE UNIQUE INDEX "CheckoutClaim_orderId_key" ON "CheckoutClaim"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "CheckoutClaim_cartId_requestId_key" ON "CheckoutClaim"("cartId", "requestId");

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "Cart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_checkoutClaimId_fkey" FOREIGN KEY ("checkoutClaimId") REFERENCES "CheckoutClaim"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckoutClaim" ADD CONSTRAINT "CheckoutClaim_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "Cart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_quantity_check" CHECK ("quantity" > 0);
ALTER TABLE "CheckoutClaim"
    ADD CONSTRAINT "CheckoutClaim_order_check" CHECK (("status" = 'COMMITTED') = ("orderId" IS NOT NULL)),
    ADD CONSTRAINT "CheckoutClaim_resolution_check" CHECK (("status" = 'OPEN') = ("resolvedAt" IS NULL));

