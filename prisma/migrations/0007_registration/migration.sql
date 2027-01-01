BEGIN;
-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "bookingRules" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "Registration" ADD COLUMN     "answer" TEXT,
ADD COLUMN     "expires" TIMESTAMP(3),
ADD COLUMN     "leader" TEXT,
ADD COLUMN     "passId" TEXT,
ADD COLUMN     "passState" TEXT NOT NULL DEFAULT 'NONE',
ADD COLUMN     "payment" TEXT NOT NULL DEFAULT 'NONE',
ADD COLUMN     "selections" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "team" TEXT;

-- CreateTable
CREATE TABLE "BookingQueue" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "registrationId" TEXT NOT NULL,
    "activity" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'WAITING',
    "auto" BOOLEAN NOT NULL DEFAULT false,
    "skipped" INTEGER NOT NULL DEFAULT 0,
    "queuedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires" TIMESTAMP(3),

    CONSTRAINT "BookingQueue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GateVisit" (
    "id" TEXT NOT NULL,
    "registrationId" TEXT NOT NULL,
    "zoneId" TEXT NOT NULL,
    "activity" TEXT NOT NULL DEFAULT '',
    "entered" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "exited" TIMESTAMP(3),

    CONSTRAINT "GateVisit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingHistory" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "before" TEXT NOT NULL,
    "after" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),

    CONSTRAINT "BookingHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingNotice" (
    "id" TEXT NOT NULL,
    "registrationId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliverAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "attempts" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BookingNotice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BookingQueue_eventId_status_queuedAt_idx" ON "BookingQueue"("eventId", "status", "queuedAt");

-- CreateIndex
CREATE INDEX "BookingQueue_expires_idx" ON "BookingQueue"("expires");

-- CreateIndex
CREATE INDEX "GateVisit_registrationId_activity_entered_idx" ON "GateVisit"("registrationId", "activity", "entered");

-- CreateIndex
CREATE INDEX "BookingHistory_eventId_at_idx" ON "BookingHistory"("eventId", "at");

-- CreateIndex
CREATE INDEX "BookingNotice_deliverAt_idx" ON "BookingNotice"("deliverAt");

-- CreateIndex
CREATE UNIQUE INDEX "Registration_passId_key" ON "Registration"("passId");

-- CreateIndex
CREATE INDEX "Registration_team_idx" ON "Registration"("team");

-- CreateIndex
CREATE INDEX "Registration_expires_idx" ON "Registration"("expires");

-- AddForeignKey
ALTER TABLE "BookingQueue" ADD CONSTRAINT "BookingQueue_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("event_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingQueue" ADD CONSTRAINT "BookingQueue_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "Registration"("registration_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GateVisit" ADD CONSTRAINT "GateVisit_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "Registration"("registration_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingNotice" ADD CONSTRAINT "BookingNotice_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "Registration"("registration_id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX "one_open_visit" ON "GateVisit" ("registrationId",activity) WHERE exited IS NULL;
CREATE UNIQUE INDEX "one_open_queue" ON "BookingQueue" ("registrationId",activity) WHERE status IN ('WAITING','OFFERED');
CREATE INDEX "booking_selections" ON "Registration" USING GIN ("selections");
CREATE FUNCTION preserve_booking_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Booking history is append only'; END;
$$;
CREATE TRIGGER preserve_history BEFORE UPDATE OR DELETE ON "BookingHistory" FOR EACH ROW EXECUTE FUNCTION preserve_booking_history();
UPDATE "Registration" SET "passId"=gen_random_uuid()::text,"passState"='ACTIVE',qr_code_url=NULL WHERE status='APPROVED';
INSERT INTO "GateVisit"(id,"registrationId","zoneId",entered)
SELECT checkin_id,registration_id,coalesce(zone_id,''),checkin_timestamp FROM "CheckIn";

COMMIT;
