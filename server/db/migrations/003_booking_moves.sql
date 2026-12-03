CREATE TABLE booking_moves (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id uuid NOT NULL REFERENCES bookings (id),
  from_slot_id uuid NOT NULL REFERENCES slots (id),
  to_slot_id uuid NOT NULL REFERENCES slots (id),
  moved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (from_slot_id <> to_slot_id)
);
