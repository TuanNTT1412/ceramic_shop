ALTER TABLE "InventoryStock"
    ADD COLUMN "stockVersion" BIGINT NOT NULL DEFAULT 0,
    ADD CONSTRAINT "InventoryStock_stock_version_check" CHECK ("stockVersion" >= 0);
