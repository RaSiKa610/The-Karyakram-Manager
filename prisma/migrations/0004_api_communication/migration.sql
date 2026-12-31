BEGIN;
CREATE TABLE "ApiBucket" (
 key TEXT PRIMARY KEY, tokens DOUBLE PRECISION NOT NULL CHECK(tokens>=0),
 touched TIMESTAMPTZ(3) NOT NULL, consumed BOOLEAN NOT NULL
);
CREATE INDEX "ApiBucket_touched_idx" ON "ApiBucket"(touched);
CREATE TABLE "ApiReceipt" (
 key TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, status INTEGER NOT NULL,
 body JSONB NOT NULL, expires TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "ApiReceipt_expires_idx" ON "ApiReceipt"(expires);
-- PostgreSQL emits these hints only after commit. No ticket or person data.
CREATE FUNCTION public.karyakram_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM pg_notify('karyakram_changes',json_build_array(COALESCE(NEW.event_id,OLD.event_id),TG_TABLE_NAME)::text);
 RETURN NULL;
END $$;
CREATE TRIGGER event_changed AFTER UPDATE OR DELETE ON "Event"
 FOR EACH ROW EXECUTE FUNCTION public.karyakram_changed();
CREATE TRIGGER checkin_changed AFTER INSERT ON "CheckIn"
 FOR EACH ROW EXECUTE FUNCTION public.karyakram_changed();
CREATE TRIGGER announcement_changed AFTER INSERT ON "Broadcast"
 FOR EACH ROW EXECUTE FUNCTION public.karyakram_changed();
CREATE TRIGGER duty_changed AFTER INSERT OR UPDATE OR DELETE ON "StaffDuty"
 FOR EACH ROW EXECUTE FUNCTION public.karyakram_changed();
CREATE TRIGGER assignment_changed AFTER INSERT OR UPDATE OR DELETE ON "StaffAssignment"
 FOR EACH ROW EXECUTE FUNCTION public.karyakram_changed();
COMMIT;
