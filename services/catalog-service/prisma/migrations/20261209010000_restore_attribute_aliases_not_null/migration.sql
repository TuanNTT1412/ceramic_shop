BEGIN;

-- Preserve the monolith invariant that an attribute without aliases has an empty list.
UPDATE "AttributeValue" SET "aliases" = ARRAY[]::TEXT[] WHERE "aliases" IS NULL;
ALTER TABLE "AttributeValue" ALTER COLUMN "aliases" SET NOT NULL;

COMMIT;
