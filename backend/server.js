const express = require('express');
const cors = require('cors');
const pool = require('./db');
const path = require('path');
require('dotenv').config();
const localStore = require('./reading-store');

const app = express();
app.use(cors());
app.use(express.json({ limit: '100kb' }));

const MAX_TEMP = Number(process.env.MAX_TEMP_C) || 30;
const MAX_HUMIDITY = Number(process.env.MAX_HUMIDITY_PERCENT) || 70;
const configuredStorage = String(process.env.STORAGE_MODE || 'supabase').toLowerCase();
const STORAGE_MODE = configuredStorage === 'postgres' ? 'supabase' : configuredStorage;

if (!['file', 'supabase'].includes(STORAGE_MODE)) {
  throw new Error('STORAGE_MODE must be either "file" or "supabase"');
}

async function ensureSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS climate_readings (
      id BIGSERIAL PRIMARY KEY,
      device_id VARCHAR(64) NOT NULL DEFAULT 'SMART_ROOM_01',
      temperature_c NUMERIC(5,2) NOT NULL,
      humidity_percent NUMERIC(5,2) NOT NULL,
      status VARCHAR(16) NOT NULL,
      recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_climate_readings_recorded_at
    ON climate_readings (recorded_at DESC);
  `);
}

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'smart-room-monitor',
    storage: STORAGE_MODE,
    maxTemperatureC: MAX_TEMP,
    maxHumidityPercent: MAX_HUMIDITY,
  });
});

app.post('/api/readings', async (req, res) => {
  const temperature = Number(req.body.temperature_c ?? req.body.temperature);
  const humidity = Number(req.body.humidity_percent ?? req.body.humidity);
  const deviceId = String(req.body.device_id || 'SMART_ROOM_01').trim().slice(0, 64);

  if (!Number.isFinite(temperature) || temperature < -50 || temperature > 150) {
    return res.status(400).json({ error: 'temperature_c must be a number between -50 and 150' });
  }
  if (!Number.isFinite(humidity) || humidity < 0 || humidity > 100) {
    return res.status(400).json({ error: 'humidity_percent must be a number between 0 and 100' });
  }

  const status = temperature > MAX_TEMP || humidity > MAX_HUMIDITY ? 'WARNING' : 'NORMAL';
  try {
    const reading = STORAGE_MODE === 'supabase'
      ? (await pool.query(
        `INSERT INTO climate_readings (device_id, temperature_c, humidity_percent, status)
         VALUES ($1, $2, $3, $4)
         RETURNING id, device_id, temperature_c, humidity_percent, status, recorded_at`,
        [deviceId, temperature, humidity, status]
      )).rows[0]
      : localStore.createReading({ deviceId, temperature, humidity, status });
    res.status(201).json({ message: 'Reading recorded', limits: { temperature_c: MAX_TEMP, humidity_percent: MAX_HUMIDITY }, reading });
  } catch (err) {
    console.error('Failed to record climate reading:', err.message);
    res.status(500).json({ error: 'Failed to save climate reading' });
  }
});

app.get('/api/readings/latest', async (req, res) => {
  const deviceId = String(req.query.device_id || '').trim();
  try {
    const reading = STORAGE_MODE === 'supabase'
      ? (await pool.query(
        `SELECT id, device_id, temperature_c, humidity_percent, status, recorded_at
         FROM climate_readings
         WHERE ($1::text = '' OR device_id = $1)
         ORDER BY recorded_at DESC
         LIMIT 1`,
        [deviceId]
      )).rows[0]
      : localStore.listReadings(deviceId).slice(-1)[0];
    if (!reading) return res.status(404).json({ error: 'No readings found' });
    res.json(reading);
  } catch (err) {
    console.error('Failed to retrieve latest reading:', err.message);
    res.status(500).json({ error: 'Failed to retrieve latest reading' });
  }
});

app.get('/api/readings', async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 1000);
  const deviceId = String(req.query.device_id || '').trim();
  try {
    const readings = STORAGE_MODE === 'supabase'
      ? (await pool.query(
        `SELECT id, device_id, temperature_c, humidity_percent, status, recorded_at
         FROM climate_readings
         WHERE ($1::text = '' OR device_id = $1)
         ORDER BY recorded_at DESC
         LIMIT $2`,
        [deviceId, limit]
      )).rows.reverse()
      : localStore.listReadings(deviceId).slice(-limit);
    res.json(readings);
  } catch (err) {
    console.error('Failed to retrieve readings:', err.message);
    res.status(500).json({ error: 'Failed to retrieve readings' });
  }
});

app.get('/api/readings/history', async (req, res) => {
  const hours = Math.min(Math.max(Number(req.query.hours) || 24, 1), 168);
  const deviceId = String(req.query.device_id || '').trim();
  try {
    const readings = STORAGE_MODE === 'supabase'
      ? (await pool.query(
        `SELECT id, device_id, temperature_c, humidity_percent, status, recorded_at
         FROM climate_readings
         WHERE recorded_at >= NOW() - ($1 * INTERVAL '1 hour')
           AND ($2::text = '' OR device_id = $2)
         ORDER BY recorded_at ASC`,
        [hours, deviceId]
      )).rows
      : localStore.listReadings(deviceId).filter(
        (reading) => new Date(reading.recorded_at).getTime() >= Date.now() - hours * 60 * 60 * 1000
      );
    res.json(readings);
  } catch (err) {
    console.error('Failed to retrieve reading history:', err.message);
    res.status(500).json({ error: 'Failed to retrieve history' });
  }
});

app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;
const initialize = STORAGE_MODE === 'supabase' ? ensureSchema() : Promise.resolve();

initialize
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Database initialization failed:', err.message);
    process.exit(1);
  });