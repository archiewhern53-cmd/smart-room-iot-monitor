const fs = require('fs');
const path = require('path');

const dataFile = process.env.CLIMATE_DATA_FILE || path.join(__dirname, 'data', 'readings.json');
const dataDirectory = path.dirname(dataFile);

function readAll() {
  if (!fs.existsSync(dataFile)) return [];
  const contents = fs.readFileSync(dataFile, 'utf8');
  const readings = JSON.parse(contents);
  if (!Array.isArray(readings)) {
    throw new Error('Local readings data must be a JSON array');
  }
  return readings;
}

function writeAll(readings) {
  fs.mkdirSync(dataDirectory, { recursive: true });
  const temporaryFile = `${dataFile}.tmp`;
  fs.writeFileSync(temporaryFile, JSON.stringify(readings, null, 2));
  fs.renameSync(temporaryFile, dataFile);
}

function createReading({ deviceId, temperature, humidity, status }) {
  const readings = readAll();
  const reading = {
    id: readings.reduce((highest, item) => Math.max(highest, Number(item.id) || 0), 0) + 1,
    device_id: deviceId,
    temperature_c: temperature,
    humidity_percent: humidity,
    status,
    recorded_at: new Date().toISOString(),
  };
  readings.push(reading);
  writeAll(readings);
  return reading;
}

function listReadings(deviceId = '') {
  return readAll()
    .filter((reading) => !deviceId || reading.device_id === deviceId)
    .sort((a, b) => new Date(a.recorded_at) - new Date(b.recorded_at));
}

module.exports = { createReading, listReadings };
