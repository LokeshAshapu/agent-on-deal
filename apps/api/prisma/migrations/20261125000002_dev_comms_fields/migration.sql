-- Add local development messaging metadata fields to communication_events
ALTER TABLE "communication_events"
  ADD COLUMN IF NOT EXISTS "subject" TEXT,
  ADD COLUMN IF NOT EXISTS "body" TEXT,
  ADD COLUMN IF NOT EXISTS "isSimulated" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "metadataJson" JSONB;

CREATE INDEX IF NOT EXISTS "communication_events_channel_createdAt_idx"
  ON "communication_events" ("channel", "createdAt");
