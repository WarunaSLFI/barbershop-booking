CREATE TABLE slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  starts_at timestamptz NOT NULL UNIQUE,
  is_open boolean NOT NULL DEFAULT true,
  CHECK (starts_at = date_bin('30 minutes', starts_at, TIMESTAMPTZ '2000-01-01 00:00:00+00'))
);

CREATE TABLE bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_id uuid NOT NULL REFERENCES slots (id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  cancelled_at timestamptz,
  CHECK (cancelled_at IS NULL OR cancelled_at >= created_at)
);

CREATE UNIQUE INDEX bookings_one_active_per_slot
  ON bookings (slot_id)
  WHERE cancelled_at IS NULL;
