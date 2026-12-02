CREATE TABLE IF NOT EXISTS climate_readings (
  id BIGSERIAL PRIMARY KEY,
  device_id VARCHAR(64) NOT NULL DEFAULT 'SMART_ROOM_01',
  temperature_c NUMERIC(5,2) NOT NULL,
  humidity_percent NUMERIC(5,2) NOT NULL,
  status VARCHAR(16) NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_climate_readings_recorded_at
ON climate_readings (recorded_at DESC);
