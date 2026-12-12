ALTER TABLE "OutboxEvent" ADD COLUMN "publishedAt" TIMESTAMP(3);
CREATE INDEX "outbox_projection_publish_idx"
ON "OutboxEvent"("status", "publishedAt", "aggregateVersion");
