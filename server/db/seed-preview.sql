-- Optional local development data; no customer information is stored.
INSERT INTO slots (starts_at)
SELECT date_bin('30 minutes', statement_timestamp(), TIMESTAMPTZ '2000-01-01 00:00:00+00')
       + INTERVAL '1 day' + step * INTERVAL '30 minutes'
FROM generate_series(0, 7) AS step
ON CONFLICT (starts_at) DO NOTHING;
