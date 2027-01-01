BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- A loose phonetic form for Hindi and Marathi names alongside the original text.
CREATE FUNCTION discovery_fold(input text) RETURNS text
LANGUAGE plpgsql IMMUTABLE STRICT PARALLEL SAFE AS $$
DECLARE
  result text := '';
  ch text;
  next_ch text;
  source text := lower(input);
BEGIN
  IF source !~ '[ऀ-ॿ]' THEN RETURN source; END IF;
  FOR i IN 1..length(source) LOOP
    ch := substr(source,i,1);
    IF ch ~ '[कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसहळ]' THEN
      next_ch := substr(source,i+1,1);
      result := result || CASE ch WHEN 'क' THEN 'k' WHEN 'ख' THEN 'kh' WHEN 'ग' THEN 'g' WHEN 'घ' THEN 'gh' WHEN 'ङ' THEN 'n' WHEN 'च' THEN 'ch' WHEN 'छ' THEN 'chh' WHEN 'ज' THEN 'j' WHEN 'झ' THEN 'jh' WHEN 'ञ' THEN 'n' WHEN 'ट' THEN 't' WHEN 'ठ' THEN 'th' WHEN 'ड' THEN 'd' WHEN 'ढ' THEN 'dh' WHEN 'ण' THEN 'n' WHEN 'त' THEN 't' WHEN 'थ' THEN 'th' WHEN 'द' THEN 'd' WHEN 'ध' THEN 'dh' WHEN 'न' THEN 'n' WHEN 'प' THEN 'p' WHEN 'फ' THEN 'ph' WHEN 'ब' THEN 'b' WHEN 'भ' THEN 'bh' WHEN 'म' THEN 'm' WHEN 'य' THEN 'y' WHEN 'र' THEN 'r' WHEN 'ल' THEN 'l' WHEN 'व' THEN 'v' WHEN 'श' THEN 'sh' WHEN 'ष' THEN 'sh' WHEN 'स' THEN 's' WHEN 'ह' THEN 'h' WHEN 'ळ' THEN 'l' END;
      IF next_ch ~ '[कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसहळंँ]' THEN result:=result||'a'; END IF;
    ELSE
      result:=result||CASE ch WHEN 'अ' THEN 'a' WHEN 'आ' THEN 'a' WHEN 'इ' THEN 'i' WHEN 'ई' THEN 'i' WHEN 'उ' THEN 'u' WHEN 'ऊ' THEN 'u' WHEN 'ऋ' THEN 'ri' WHEN 'ए' THEN 'e' WHEN 'ऐ' THEN 'ai' WHEN 'ओ' THEN 'o' WHEN 'औ' THEN 'au' WHEN 'ऑ' THEN 'o' WHEN 'ा' THEN 'a' WHEN 'ि' THEN 'i' WHEN 'ी' THEN 'i' WHEN 'ु' THEN 'u' WHEN 'ू' THEN 'u' WHEN 'ृ' THEN 'ri' WHEN 'े' THEN 'e' WHEN 'ै' THEN 'ai' WHEN 'ो' THEN 'o' WHEN 'ौ' THEN 'au' WHEN 'ॉ' THEN 'o' WHEN 'ं' THEN 'n' WHEN 'ँ' THEN 'n' WHEN 'ः' THEN 'h' WHEN '्' THEN '' WHEN '़' THEN '' ELSE ch END;
    END IF;
  END LOOP;
  RETURN result;
END $$;

CREATE FUNCTION discovery_text(title text,detail text,kind text,venue text,address text,city text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT public.discovery_fold(title||' '||coalesce(detail,'')||' '||kind||' '||venue||' '||address||' '||coalesce(city,''))
$$;
CREATE INDEX discovery_words ON "Event" USING gin(to_tsvector('simple',discovery_text(event_name,event_description,event_category,venue_name,venue_address,city)));
CREATE INDEX discovery_typo ON "Event" USING gin(discovery_text(event_name,event_description,event_category,venue_name,venue_address,city) gin_trgm_ops);
CREATE INDEX discovery_location ON "Event"(latitude,longitude) WHERE NOT online;

CREATE TABLE "DiscoverySignal" (
 "eventId" text NOT NULL REFERENCES "Event"(event_id) ON DELETE CASCADE ON UPDATE CASCADE,
 hour timestamptz(3) NOT NULL, kind text NOT NULL CHECK(kind IN ('view','share','save','registration')),
 count integer NOT NULL DEFAULT 1 CHECK(count>0), PRIMARY KEY("eventId",hour,kind)
);
CREATE INDEX "DiscoverySignal_hour_idx" ON "DiscoverySignal"(hour);
CREATE TABLE "DiscoveryDedup" (key text PRIMARY KEY,expires timestamptz(3) NOT NULL);
CREATE INDEX "DiscoveryDedup_expires_idx" ON "DiscoveryDedup"(expires);
CREATE TABLE "DiscoveryRank" (
 "eventId" text PRIMARY KEY REFERENCES "Event"(event_id) ON DELETE CASCADE ON UPDATE CASCADE,
 trend double precision NOT NULL DEFAULT 0,related text[] DEFAULT ARRAY[]::text[],"relatedAt" timestamptz(3)
);
CREATE TABLE "DiscoveryProfile" (
 "userId" text PRIMARY KEY REFERENCES "User"(user_id) ON DELETE CASCADE ON UPDATE CASCADE,
 enabled boolean NOT NULL DEFAULT true,peers text[] DEFAULT ARRAY[]::text[],refreshed timestamptz(3)
);
CREATE INDEX "DiscoveryProfile_refreshed_idx" ON "DiscoveryProfile"(refreshed);

-- Keep the first trend refresh meaningful on an upgrade, without re-counting new bookings.
INSERT INTO "DiscoverySignal"("eventId",hour,kind,count)
SELECT event_id,date_trunc('hour',registration_date AT TIME ZONE 'UTC'),'registration',count(DISTINCT user_id)
FROM "Registration" WHERE status='APPROVED' AND registration_date >= (now() AT TIME ZONE 'UTC')-interval '12 months'
GROUP BY event_id,2;
COMMIT;
