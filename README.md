# Smart Room IoT Temperature and Humidity Monitor

A complete ESP32, DHT11, I2C LCD, buzzer, LED, Supabase, API, and browser dashboard project.

## Hardware wiring

| Component | ESP32 connection |
|---|---|
| DHT11 VCC | 3V3 |
| DHT11 GND | GND |
| DHT11 DATA | GPIO18 |
| LCD VCC | 3V3 (or use a level shifter if powered at 5V) |
| LCD GND | GND |
| LCD SDA | GPIO21 |
| LCD SCL | GPIO22 |
| LED module control (active-low) | GPIO19 |
| Active buzzer module control (active-high) | GPIO23 |
| Fan driver control (active-low) | GPIO26 |

Use an active-low logic-level MOSFET driver rated for your fan's voltage and current:

- Fan positive -> external supply positive (use the fan's rated voltage).
- Fan negative -> MOSFET driver load/output terminal.
- Driver ground/source and external supply negative -> ESP32 GND.
- Driver control/input -> GPIO26.

Never power the fan directly from an ESP32 GPIO. The firmware turns the fan on at 31 C and off at 30 C; if the sensor fails, it turns the fan on as a precaution. The LED and buzzer warn when temperature exceeds 31 C or humidity exceeds 70%.

## Run the dashboard and API

The app uses Supabase PostgreSQL by default. It also supports local JSON-file storage for development.

1. Install Node.js if it is not already installed.
2. In `backend/.env`, set `STORAGE_MODE=supabase` and set `DATABASE_URL` to the PostgreSQL connection string from your Supabase project's **Connect** panel. For local or IPv4-only deployments, use the Supabase session pooler connection string. Keep this value private and on the server; do not put it in browser code.
3. From PowerShell at the project root, start the app:
   ```powershell
   cd C:\Users\Q.C\rfid-attendance-system
   npm.cmd start
   ```
   If dependencies are not installed yet, run `npm.cmd install --prefix backend` once first.
4. Open `http://localhost:3000`. Check `http://localhost:3000/api/health` for service status. The server creates the `climate_readings` table and its index on startup; alternatively, run `database/schema.sql` in the Supabase SQL Editor.
5. Run `npm.cmd test` from the project root to check local reading storage.

The default warning limits are 31 C and 70 percent relative humidity. Configure `MAX_TEMP_C` and `MAX_HUMIDITY_PERCENT` in `backend/.env`.

For local development without Supabase, set `STORAGE_MODE=file`; readings are then saved in `backend/data/readings.json`. Existing `STORAGE_MODE=postgres` settings are accepted as an alias for `supabase`.

## Firmware setup

1. Install the ESP32 board package in Arduino IDE.
2. Install `DHT sensor library` and `LiquidCrystal I2C`.
3. Open `firmware/smart_room_monitor.ino`.
4. Set the Wi-Fi credentials and set `API_HOST` to the PC running the server's current IPv4 address (the sketch currently uses `http://172.20.10.3:3000`). Do not use `localhost` on the ESP32. The ESP32 and PC must be on the same network, and Windows Firewall must allow Node.js on TCP port 3000.
5. Confirm the LCD I2C address with 0x27 or 0x3F if needed.
6. Select the matching ESP32 board in Arduino IDE, connect by USB, and upload.

The firmware reads every 2 seconds, posts every 30 seconds, updates the LCD and local alarm outputs, and retries Wi-Fi automatically.
