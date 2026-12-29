-- Prisma 5 does not express partial indexes.
BEGIN;
CREATE UNIQUE INDEX IF NOT EXISTS "Registration_active_per_user"
  ON "Registration" (event_id,user_id) WHERE status NOT IN ('CANCELLED','REJECTED');
CREATE INDEX IF NOT EXISTS "OutboxJob_pending"
  ON "OutboxJob" ("runAt",id) WHERE "completedAt" IS NULL AND "failedAt" IS NULL;
COMMIT;
