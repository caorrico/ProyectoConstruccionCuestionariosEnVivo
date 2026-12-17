ALTER TABLE rounds ADD COLUMN scoring_delivered_at timestamptz;
CREATE INDEX rounds_pending_scoring ON rounds(closes_at) WHERE scoring_delivered_at IS NULL;
