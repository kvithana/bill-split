-- Bill Split receipts table
-- Apply via Supabase dashboard SQL editor

CREATE TABLE IF NOT EXISTS receipts (
  id            TEXT PRIMARY KEY,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  bill_name     TEXT,
  image_url     TEXT NOT NULL DEFAULT '',
  metadata      JSONB NOT NULL DEFAULT '{}',
  people        JSONB NOT NULL DEFAULT '[]',
  line_items    JSONB NOT NULL DEFAULT '[]',
  adjustments   JSONB NOT NULL DEFAULT '[]',
  owner_id      TEXT NOT NULL,
  device_id     TEXT NOT NULL,
  is_shared     BOOLEAN NOT NULL DEFAULT false,
  share_key     TEXT UNIQUE,
  hash          TEXT NOT NULL DEFAULT '',
  last_synced_at TIMESTAMPTZ,
  -- Finalised: splits are locked, payments can still be recorded.
  is_settled    BOOLEAN NOT NULL DEFAULT false
);

-- Existing databases created before is_settled was added:
-- ALTER TABLE receipts ADD COLUMN IF NOT EXISTS is_settled BOOLEAN NOT NULL DEFAULT false;

-- Everything else lives in the JSONB columns and is normalised on read, so new fields
-- need no migration: split methods on line_items/adjustments (`splitting.method`),
-- payments on people (`payment`), and who paid in metadata (`paidBy`).
-- Writes are compare-and-swap on `hash` (see lib/server/receipt-repository.ts).

CREATE INDEX IF NOT EXISTS idx_receipts_owner_id ON receipts (owner_id);
CREATE INDEX IF NOT EXISTS idx_receipts_share_key ON receipts (share_key) WHERE share_key IS NOT NULL;

-- Only the server (service role) may touch this table; the API routes check the device id /
-- share key headers. RLS is on with no policies, so the public browser key gets nothing.
-- Browsers hear about changes over a broadcast channel (see lib/realtime.ts).
-- Safe to run again on an existing database.
ALTER TABLE receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE receipts FROM anon, authenticated;

-- Older versions streamed rows to browsers through this publication.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'receipts'
  ) THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE receipts;
  END IF;
END $$;
