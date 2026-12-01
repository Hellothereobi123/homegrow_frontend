# HydroOS mobile app (Supabase version)

A React Native (Expo) app for monitoring and controlling automated hydroponic systems. A Raspberry Pi
next to the plants reads the sensors and uploads readings to **Supabase**. The app signs you in,
loads your readings, and shows them per growing system. When the cloud can't be reached, the
Android app can pull recent readings straight from the Pi over **Bluetooth LE**.

> This folder is the **Supabase-based** app. The oneM2M version, where the phone talks to an
> ACME CSE on the Pi, lives in `../homegrow_frontend_onem2m`.

```
 Raspberry Pi (sensors) ──uploads──▶ Supabase (sensor_readings) ──every 5 min──▶ App
        │                                                                         ▲
        └──────────────── Bluetooth LE fallback (last 50 readings) ───────────────┘
```

## Features

- **Accounts** with Supabase Auth (email and password). You stay signed in across restarts.
- **Systems built from the data.** Each distinct `system_name` in your readings becomes a system card.
  You can label a system with a crop, location and tier count.
- **Dashboard** for each system: pH, EC, water temperature, air temperature, humidity, light and CO₂,
  each with its optimal range, status and a trend chart.
- **Low-water alert:** a popup and banner when the reservoir drops below the low-level sensor.
- **Controls** (pH target, dosing, lights), **Plant Vision** images with insights, **History** charts,
  and a **Sensors** reference page.
- **Auto-refresh** every 5 minutes. If a refresh fails, the last good data stays on screen and the
  system is marked offline.
- **Bluetooth fallback** (Android development build only): scan for a nearby `HydroPi`, then pull its
  latest readings. See [`ble-protocol.md`](ble-protocol.md).

## Tech stack

| Area | Choice |
|---|---|
| Framework | Expo SDK 57, React Native 0.86, React 19, TypeScript |
| Navigation | Expo Router (file-based routes in `src/app/`) |
| Backend | Supabase: Postgres table `sensor_readings`, Supabase Auth |
| Bluetooth | `react-native-ble-plx` (needs a development build, not Expo Go) |
| Charts | Small custom SVG charts (`react-native-svg`) |

## Getting started

### Prerequisites

- Node.js (LTS) and npm
- For the phone app: Android Studio (Android SDK and `adb`), and an Android phone with
  **USB debugging** turned on

### Install

```bash
npm install
```

Add packages with `npx expo install <package>`, not `npm install <package>`, so the versions match
the Expo SDK.

### Run in a web browser (quickest)

```bash
npm run web
```

Good for checking UI and data. Bluetooth isn't available on the web.

### Run on an Android phone

The app uses Bluetooth, which needs a **development build**; Expo Go won't work.

1. Build and install the development build (needed the first time, and after adding native
   packages or changing `app.json`):

   ```bash
   npm run android
   ```

2. For everyday JavaScript changes, start Metro and keep it running:

   ```bash
   npx expo start --dev-client
   ```

3. **On networks that block device-to-device traffic** (such as campus Wi-Fi), connect the phone over
   USB, forward Metro's port, then open the app pointed at `localhost`:

   ```bash
   adb reverse tcp:8081 tcp:8081
   ```

   ```bash
   adb shell am start -a android.intent.action.VIEW -d "exp+automatedhydroponicpj5e://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081" com.hydroos.automatedhydroponic
   ```

   On home Wi-Fi or a phone hotspot, step 1 alone is enough.

Don't start Metro with `--localhost`: USB forwarding can't reach it, and the app fails with
"unexpected end of stream". More troubleshooting is in [`PROGRESS.md`](PROGRESS.md), section 3.

## Accounts and data

- Create an account in the app. The **username must match the one your Pi uploads readings under**
  (the Pi's `SUPABASE_USERNAME`, default `admin`). The app shows only rows with that username.
- Readings come from the Supabase table `sensor_readings`. The app reads these columns; any of them
  can be `null`, which shows as "—":

  | Column | Meaning |
  |---|---|
  | `recorded_at` | Time of the reading (UTC) |
  | `ph`, `ec` | pH and EC (mS/cm) |
  | `water_temp`, `temperature_c` | Water and air temperature (°C) |
  | `humidity`, `light_intensity`, `co2` | % RH, lux, ppm |
  | `water_level` | `false` = water below the low-level sensor |
  | `system_name` | Which growing system the row belongs to |
  | `username` | Which account the row belongs to |

- The Supabase URL and **publishable** key are in [`src/lib/supabase.ts`](src/lib/supabase.ts).
  The publishable key is safe to ship in an app; Supabase Row Level Security decides what it can read.
- Sample data for testing: [`data/dummy_sensor_readings.csv`](data/dummy_sensor_readings.csv)
  (import it into `sensor_readings` from the Supabase dashboard).

## Project structure

| Path | What's there |
|---|---|
| `src/app/index.tsx` | Most of the app: home, system detail, dashboard, controls, vision, history, modals, Supabase queries |
| `src/app/_layout.tsx` | Root layout |
| `src/lib/supabase.ts` | Supabase client, saved sessions, auth helpers |
| `src/components/login-screen.tsx` | Sign in and create account |
| `src/ble/pi-ble.ts` | Bluetooth scan and transfer |
| `src/constants/hydro-colors.ts` | App colors and fonts |
| `ble-protocol.md` | Bluetooth contract between the Pi and the app |
| `pi/` | Pi-side Bluetooth server work (still a `bless` example) |
| `data/` | Sample sensor data |
| `app.json` | Expo config, including the Bluetooth plugin and Android package name |
| `PROGRESS.md` | Detailed progress log, phone setup and open items |
| `android/` | Generated by Expo; not in git and not edited by hand |

## Checks

Run both before committing:

```bash
npx tsc --noEmit
```

```bash
npx expo lint
```

## Known limitations

- **The username filter runs in the app, so it isn't a security boundary.** Usernames also aren't
  unique. The fix is a `profiles` table plus an RLS policy that returns only the signed-in user's rows.
- **Bluetooth is untested against a real Pi,** because the Pi's server in `pi/` is still the `bless`
  example.
- **Plant Vision insights are placeholders** until an `insights` column exists
  (`USE_DUMMY_INSIGHT` in `src/app/index.tsx`).
- **Release (standalone) APK builds fail** with the Android SDK's CMake 3.22; see `PROGRESS.md`
  for the fix.

## Related folders

| Folder | What it is |
|---|---|
| `../HydroponicPiLogic` | Raspberry Pi code: sensors, control loop, Supabase uploads |
| `../homegrow_frontend_onem2m` | oneM2M version of this app |
