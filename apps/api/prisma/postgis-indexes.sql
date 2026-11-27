-- AGENT ON DEAL — Idempotent PostGIS & Search Optimization Script
-- Executed automatically during container/VPS database bootstrap after Prisma schema sync.

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Keep PostGIS geometry(Point, 4326) synchronized whenever latitude/longitude are written
CREATE OR REPLACE FUNCTION sync_property_geopoint()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.latitude IS NOT NULL AND NEW.longitude IS NOT NULL THEN
    NEW."geoPoint" := ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326);
  ELSE
    NEW."geoPoint" := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_properties_sync_geopoint ON properties;
CREATE TRIGGER trg_properties_sync_geopoint
BEFORE INSERT OR UPDATE OF latitude, longitude ON properties
FOR EACH ROW
EXECUTE FUNCTION sync_property_geopoint();

-- Spatial GIST index for ST_DWithin / ST_MakeEnvelope bounding-box map discovery
CREATE INDEX IF NOT EXISTS idx_properties_geopoint_gist
  ON properties USING GIST ("geoPoint");

-- Full-text & trigram search indexes for PostgreSQL search engine mode
CREATE INDEX IF NOT EXISTS idx_property_listings_title_trgm
  ON property_listings USING GIN (title gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_localities_name_trgm
  ON localities USING GIN (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_cities_name_trgm
  ON cities USING GIN (name gin_trgm_ops);
