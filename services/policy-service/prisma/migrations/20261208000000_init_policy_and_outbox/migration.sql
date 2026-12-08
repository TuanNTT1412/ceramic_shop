BEGIN;

CREATE TYPE "OutboxAggregateType" AS ENUM ('STORE_POLICY');
CREATE TYPE "OutboxEventType" AS ENUM ('STORE_POLICY_PUBLISHED', 'STORE_POLICY_WITHDRAWN');
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'PROCESSING', 'PROCESSED', 'DEAD');

CREATE TABLE "StorePolicy" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT,
    "draftContent" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StorePolicy_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "store_policy_active_content_check"
        CHECK (NOT "isActive" OR ("content" IS NOT NULL AND "content" ~ '[^[:space:]]'))
);

CREATE UNIQUE INDEX "StorePolicy_code_key" ON "StorePolicy" ("code");

CREATE TABLE "OutboxEvent" (
    "id" TEXT PRIMARY KEY,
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
    CONSTRAINT "outbox_aggregate_event_check" CHECK (
        "aggregateType" = 'STORE_POLICY' AND "eventType" IN ('STORE_POLICY_PUBLISHED', 'STORE_POLICY_WITHDRAWN')
    ),
    CONSTRAINT "outbox_version_check" CHECK ("aggregateVersion" > 0),
    CONSTRAINT "outbox_attempts_check" CHECK ("attempts" >= 0)
);
CREATE UNIQUE INDEX "outbox_aggregate_version_key"
    ON "OutboxEvent" ("aggregateType", "aggregateId", "aggregateVersion");
CREATE INDEX "OutboxEvent_status_nextAttemptAt_idx" ON "OutboxEvent" ("status", "nextAttemptAt");
CREATE INDEX "OutboxEvent_status_leaseUntil_idx" ON "OutboxEvent" ("status", "leaseUntil");

-- Keep the high-water mark independent of row retention. Gaps are expected.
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

COMMIT;
