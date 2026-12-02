const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { after, test } = require('node:test');

const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'smart-room-monitor-'));
process.env.CLIMATE_DATA_FILE = path.join(tempDirectory, 'readings.json');
const store = require('../reading-store');

after(() => {
  fs.rmSync(tempDirectory, { recursive: true, force: true });
});

test('stores readings and filters them by device', () => {
  const first = store.createReading({
    deviceId: 'ROOM_A',
    temperature: 24.5,
    humidity: 52,
    status: 'NORMAL',
  });
  store.createReading({
    deviceId: 'ROOM_B',
    temperature: 31,
    humidity: 72,
    status: 'WARNING',
  });

  assert.equal(first.id, 1);
  assert.equal(store.listReadings().length, 2);
  assert.equal(store.listReadings('ROOM_A').length, 1);
  assert.equal(store.listReadings('ROOM_A')[0].temperature_c, 24.5);
});
