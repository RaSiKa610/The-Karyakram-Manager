BEGIN;
CREATE TABLE "MediaAsset" (
 id TEXT PRIMARY KEY, "organizationId" TEXT, "eventId" TEXT, "ownerId" TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('cover','gallery','logo','profile','document','certificate')),
 state TEXT NOT NULL CHECK(state IN ('legacy','staged','processing','ready','partial')),
 files JSONB NOT NULL, bytes INTEGER NOT NULL CHECK(bytes >= 0),
 "deleteAt" TIMESTAMPTZ(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "MediaAsset_organizationId_idx" ON "MediaAsset"("organizationId");
CREATE INDEX "MediaAsset_eventId_idx" ON "MediaAsset"("eventId");
CREATE INDEX "MediaAsset_deleteAt_idx" ON "MediaAsset"("deleteAt");

CREATE TABLE "LegacyCover" (
 id TEXT PRIMARY KEY REFERENCES "MediaAsset"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 image BYTEA NOT NULL, thumbnail BYTEA NOT NULL
);
INSERT INTO "MediaAsset"(id,"organizationId","eventId","ownerId",kind,state,files,bytes)
 SELECT c.id,e.organization_id,c.event_id,e.created_by,'cover','legacy','{}',
 octet_length(c.image)+octet_length(c.thumbnail)
 FROM "EventCover" c JOIN "Event" e ON c.event_id=e.event_id;
INSERT INTO "LegacyCover" SELECT id,image,thumbnail FROM "EventCover";
INSERT INTO "OutboxJob"(id,kind,payload,"dedupeKey")
 SELECT 'media:'||id,'media.optimize',jsonb_build_object('id',id),'media:'||id FROM "LegacyCover";
ALTER TABLE "EventCover" DROP COLUMN image, DROP COLUMN thumbnail,
 ADD CONSTRAINT "EventCover_id_fkey" FOREIGN KEY (id) REFERENCES "MediaAsset"(id)
 ON DELETE RESTRICT ON UPDATE CASCADE;

-- Unlink immediately, retain private objects and their quota charge for recovery.
CREATE FUNCTION retire_cover() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE "MediaAsset" SET "deleteAt"=COALESCE("deleteAt",CURRENT_TIMESTAMP+interval '7 days')
 WHERE id=OLD.id;
 RETURN OLD;
END $$;
CREATE TRIGGER retire_cover AFTER DELETE ON "EventCover" FOR EACH ROW EXECUTE FUNCTION retire_cover();

CREATE FUNCTION retire_event_media() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE "MediaAsset" SET "deleteAt"=CURRENT_TIMESTAMP+interval '30 days'
 WHERE "eventId"=OLD.event_id AND state<>'staged' AND kind IN ('cover','gallery','document');
 RETURN OLD;
END $$;
CREATE TRIGGER retire_event_media BEFORE DELETE ON "Event" FOR EACH ROW EXECUTE FUNCTION retire_event_media();
CREATE TABLE "EnvironmentBinding" (
 id INTEGER PRIMARY KEY CHECK(id=1), name TEXT NOT NULL
);
COMMIT;
