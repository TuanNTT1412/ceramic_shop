-- CreateEnum
CREATE TYPE "AttributeScope" AS ENUM ('PRODUCT', 'VARIANT');

-- CreateEnum
CREATE TYPE "AttributeCardinality" AS ENUM ('SINGLE', 'MULTIPLE');

-- CreateEnum
CREATE TYPE "OutboxAggregateType" AS ENUM ('PRODUCT');

-- CreateEnum
CREATE TYPE "OutboxEventType" AS ENUM ('PRODUCT_CHANGED', 'PRODUCT_REMOVED', 'INVENTORY_SYNC_REQUESTED');

-- CreateEnum
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'PROCESSING', 'PROCESSED', 'DEAD');

-- CreateTable
CREATE TABLE "Category" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isReturnable" BOOLEAN NOT NULL DEFAULT false,
    "aiProductCode" TEXT,
    "widthCm" DOUBLE PRECISION,
    "heightCm" DOUBLE PRECISION,
    "depthCm" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductVariant" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "variantName" TEXT NOT NULL,
    "price" INTEGER NOT NULL,

    CONSTRAINT "ProductVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VariantImage" (
    "id" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "VariantImage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttributeType" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "scope" "AttributeScope" NOT NULL,
    "cardinality" "AttributeCardinality" NOT NULL,
    "isRequired" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "AttributeType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttributeValue" (
    "id" TEXT NOT NULL,
    "attributeTypeId" TEXT NOT NULL,
    "scope" "AttributeScope" NOT NULL,
    "cardinality" "AttributeCardinality" NOT NULL,
    "code" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "domainEntityId" TEXT,
    "domainKgVersion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AttributeValue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductAttributeAssignment" (
    "productId" TEXT NOT NULL,
    "attributeValueId" TEXT NOT NULL,
    "attributeTypeId" TEXT NOT NULL,
    "scope" "AttributeScope" NOT NULL DEFAULT 'PRODUCT',
    "cardinality" "AttributeCardinality" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductAttributeAssignment_pkey" PRIMARY KEY ("productId","attributeValueId")
);

-- CreateTable
CREATE TABLE "VariantAttributeAssignment" (
    "variantId" TEXT NOT NULL,
    "attributeValueId" TEXT NOT NULL,
    "attributeTypeId" TEXT NOT NULL,
    "scope" "AttributeScope" NOT NULL DEFAULT 'VARIANT',
    "cardinality" "AttributeCardinality" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VariantAttributeAssignment_pkey" PRIMARY KEY ("variantId","attributeValueId")
);

-- CreateTable
CREATE TABLE "OutboxEvent" (
    "id" TEXT NOT NULL,
    "aggregateType" "OutboxAggregateType" NOT NULL,
    "aggregateId" TEXT NOT NULL,
    "aggregateVersion" BIGINT NOT NULL,
    "eventType" "OutboxEventType" NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMP(3),
    "lockToken" TEXT,
    "processedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutboxEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Category_name_key" ON "Category"("name");

-- CreateIndex
CREATE UNIQUE INDEX "AttributeType_code_key" ON "AttributeType"("code");

-- CreateIndex
CREATE UNIQUE INDEX "AttributeType_id_scope_cardinality_key" ON "AttributeType"("id", "scope", "cardinality");

-- CreateIndex
CREATE INDEX "AttributeValue_attributeTypeId_isActive_idx" ON "AttributeValue"("attributeTypeId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "AttributeValue_attributeTypeId_code_key" ON "AttributeValue"("attributeTypeId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "attribute_value_identity_key" ON "AttributeValue"("id", "attributeTypeId", "scope", "cardinality");

-- CreateIndex
CREATE INDEX "ProductAttributeAssignment_productId_attributeTypeId_idx" ON "ProductAttributeAssignment"("productId", "attributeTypeId");

-- CreateIndex
CREATE INDEX "ProductAttributeAssignment_attributeValueId_idx" ON "ProductAttributeAssignment"("attributeValueId");

-- CreateIndex
CREATE INDEX "VariantAttributeAssignment_variantId_attributeTypeId_idx" ON "VariantAttributeAssignment"("variantId", "attributeTypeId");

-- CreateIndex
CREATE INDEX "VariantAttributeAssignment_attributeValueId_idx" ON "VariantAttributeAssignment"("attributeValueId");

-- CreateIndex
CREATE INDEX "OutboxEvent_status_nextAttemptAt_idx" ON "OutboxEvent"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "OutboxEvent_status_leaseUntil_idx" ON "OutboxEvent"("status", "leaseUntil");

-- CreateIndex
CREATE UNIQUE INDEX "outbox_aggregate_version_key" ON "OutboxEvent"("aggregateType", "aggregateId", "aggregateVersion");

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VariantImage" ADD CONSTRAINT "VariantImage_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttributeValue" ADD CONSTRAINT "attribute_value_type_fkey" FOREIGN KEY ("attributeTypeId", "scope", "cardinality") REFERENCES "AttributeType"("id", "scope", "cardinality") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductAttributeAssignment" ADD CONSTRAINT "ProductAttributeAssignment_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductAttributeAssignment" ADD CONSTRAINT "product_assignment_value_fkey" FOREIGN KEY ("attributeValueId", "attributeTypeId", "scope", "cardinality") REFERENCES "AttributeValue"("id", "attributeTypeId", "scope", "cardinality") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "VariantAttributeAssignment" ADD CONSTRAINT "VariantAttributeAssignment_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VariantAttributeAssignment" ADD CONSTRAINT "variant_assignment_value_fkey" FOREIGN KEY ("attributeValueId", "attributeTypeId", "scope", "cardinality") REFERENCES "AttributeValue"("id", "attributeTypeId", "scope", "cardinality") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "AttributeValue" ADD CONSTRAINT "attribute_value_mapping_check"
    CHECK (("domainEntityId" IS NULL) = ("domainKgVersion" IS NULL));
ALTER TABLE "ProductAttributeAssignment" ADD CONSTRAINT "product_assignment_scope_check" CHECK ("scope" = 'PRODUCT');
ALTER TABLE "VariantAttributeAssignment" ADD CONSTRAINT "variant_assignment_scope_check" CHECK ("scope" = 'VARIANT');
CREATE UNIQUE INDEX "product_assignment_single_key" ON "ProductAttributeAssignment" ("productId", "attributeTypeId")
    WHERE "cardinality" = 'SINGLE';
CREATE UNIQUE INDEX "variant_assignment_single_key" ON "VariantAttributeAssignment" ("variantId", "attributeTypeId")
    WHERE "cardinality" = 'SINGLE';
ALTER TABLE "OutboxEvent"
    ADD CONSTRAINT "outbox_version_check" CHECK ("aggregateVersion" > 0),
    ADD CONSTRAINT "outbox_attempts_check" CHECK ("attempts" >= 0);

CREATE SEQUENCE "OutboxAggregateVersionSeq" AS BIGINT START WITH 1 CACHE 1 NO CYCLE;
CREATE FUNCTION allocate_outbox_version("OutboxAggregateType", TEXT) RETURNS BIGINT
LANGUAGE plpgsql STRICT VOLATILE SET search_path = pg_catalog, public
AS $$
BEGIN
    IF btrim($2) = '' THEN
        RAISE EXCEPTION 'Outbox aggregate ID cannot be empty' USING ERRCODE = '22023';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('ceramic_shop:outbox:' || $1::text || ':' || $2, 0));
    RETURN nextval('public."OutboxAggregateVersionSeq"'::regclass);
END;
$$;

