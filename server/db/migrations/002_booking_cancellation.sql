ALTER TABLE bookings
  ADD COLUMN cancellation_token_hash text
  CHECK (cancellation_token_hash ~ '^[0-9a-f]{64}$');
