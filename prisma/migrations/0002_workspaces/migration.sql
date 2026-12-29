BEGIN;
-- CreateEnum
CREATE TYPE "WorkspaceRole" AS ENUM ('MANAGER', 'EDITOR');

-- CreateEnum
CREATE TYPE "MembershipStatus" AS ENUM ('PENDING', 'ACTIVE', 'DECLINED', 'REVOKED');

-- DropForeignKey
ALTER TABLE "OrganizerProfile" DROP CONSTRAINT "OrganizerProfile_userId_fkey";

-- DropForeignKey
ALTER TABLE "CheckIn" DROP CONSTRAINT "CheckIn_registration_id_fkey";

-- DropForeignKey
ALTER TABLE "CheckIn" DROP CONSTRAINT "CheckIn_zone_id_fkey";

-- DropForeignKey
ALTER TABLE "StaffDuty" DROP CONSTRAINT "StaffDuty_assignment_id_fkey";

-- DropForeignKey
ALTER TABLE "StaffDuty" DROP CONSTRAINT "StaffDuty_zone_id_fkey";

-- AlterTable
ALTER TABLE "OrganizerProfile" ADD COLUMN "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
ADD COLUMN     "reviewReason" TEXT;

-- AlterTable
ALTER TABLE "Event" ADD COLUMN "organization_id" TEXT;

-- AlterTable
ALTER TABLE "Registration" ADD COLUMN     "confirmationReadyAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "StaffDuty" ADD COLUMN "event_id" TEXT;

-- CreateTable
-- Keep existing names and review states. Only previously authorized publishers
-- receive an active personal workspace when a profile is missing.
INSERT INTO "OrganizerProfile" ("userId","name","kind","city","description","status")
SELECT u.user_id, u.first_name || ' ' || u.last_name, 'Individual', '', '',
 CASE WHEN u.role IN ('HOST','ADMIN') THEN 'ACTIVE' ELSE 'PENDING' END
FROM "User" u
WHERE u.role IN ('HOST','ADMIN') OR EXISTS(SELECT 1 FROM "Event" e WHERE e.created_by=u.user_id)
ON CONFLICT ("userId") DO NOTHING;
ALTER TABLE "OrganizerProfile" ALTER COLUMN "id" DROP DEFAULT;
UPDATE "Event" e SET organization_id=o.id FROM "OrganizerProfile" o WHERE e.created_by=o."userId";
ALTER TABLE "Event" ALTER COLUMN organization_id SET NOT NULL;
UPDATE "StaffDuty" d SET event_id=a.event_id FROM "StaffAssignment" a WHERE d.assignment_id=a.assignment_id;
ALTER TABLE "StaffDuty" ALTER COLUMN event_id SET NOT NULL;
CREATE TABLE "OrganizationMember" (
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "WorkspaceRole" NOT NULL,
    "status" "MembershipStatus" NOT NULL DEFAULT 'PENDING',

    CONSTRAINT "OrganizationMember_pkey" PRIMARY KEY ("organizationId","userId")
);

-- CreateTable
CREATE TABLE "OutboxJob" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "runAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutboxJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OrganizationMember_userId_status_idx" ON "OrganizationMember"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "OutboxJob_dedupeKey_key" ON "OutboxJob"("dedupeKey");

-- CreateIndex
CREATE UNIQUE INDEX "OrganizerProfile_id_key" ON "OrganizerProfile"("id");

-- CreateIndex
CREATE INDEX "OrganizerProfile_status_idx" ON "OrganizerProfile"("status");

-- CreateIndex
CREATE INDEX "Event_organization_id_status_created_at_idx" ON "Event"("organization_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "Event_status_event_start_time_event_id_idx" ON "Event"("status", "event_start_time", "event_id");

-- CreateIndex
CREATE UNIQUE INDEX "EventZone_event_id_zone_id_key" ON "EventZone"("event_id", "zone_id");

-- CreateIndex
CREATE INDEX "Registration_user_id_status_registration_date_idx" ON "Registration"("user_id", "status", "registration_date");

-- CreateIndex
CREATE INDEX "Registration_event_id_status_registration_date_idx" ON "Registration"("event_id", "status", "registration_date");

-- CreateIndex
CREATE INDEX "Registration_event_id_qr_code_url_idx" ON "Registration"("event_id", "qr_code_url");

-- CreateIndex
CREATE UNIQUE INDEX "Registration_event_id_registration_id_user_id_key" ON "Registration"("event_id", "registration_id", "user_id");

-- CreateIndex
CREATE INDEX "CheckIn_registration_id_idx" ON "CheckIn"("registration_id");

-- CreateIndex
CREATE INDEX "Broadcast_event_id_created_at_idx" ON "Broadcast"("event_id", "created_at");

-- CreateIndex
CREATE INDEX "StaffAssignment_event_id_status_idx" ON "StaffAssignment"("event_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "StaffAssignment_event_id_assignment_id_key" ON "StaffAssignment"("event_id", "assignment_id");

-- CreateIndex
CREATE INDEX "StaffDuty_assignment_id_start_time_idx" ON "StaffDuty"("assignment_id", "start_time");

-- AddForeignKey
ALTER TABLE "OrganizerProfile" ADD CONSTRAINT "OrganizerProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganizationMember" ADD CONSTRAINT "OrganizationMember_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "OrganizerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganizationMember" ADD CONSTRAINT "OrganizationMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "OrganizerProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_event_id_registration_id_user_id_fkey" FOREIGN KEY ("event_id", "registration_id", "user_id") REFERENCES "Registration"("event_id", "registration_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_event_id_zone_id_fkey" FOREIGN KEY ("event_id", "zone_id") REFERENCES "EventZone"("event_id", "zone_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StaffDuty" ADD CONSTRAINT "StaffDuty_event_id_assignment_id_fkey" FOREIGN KEY ("event_id", "assignment_id") REFERENCES "StaffAssignment"("event_id", "assignment_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StaffDuty" ADD CONSTRAINT "StaffDuty_event_id_zone_id_fkey" FOREIGN KEY ("event_id", "zone_id") REFERENCES "EventZone"("event_id", "zone_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX "CheckIn_event_id_idx" ON "CheckIn"("event_id");
COMMIT;
