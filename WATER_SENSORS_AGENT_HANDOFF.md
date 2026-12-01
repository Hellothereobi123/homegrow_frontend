# Agent handoff: water temperature and water level (overflow) in the frontend

**For:** an agent implementing these features in the `homegrow_frontend` React Native app.
**Written:** 2026-11-07, from work done in the `automated_hydroponic_pj5e` app and the `HydroponicPiLogic` Pi repo.
**Scope:** app side only. The Pi side is already written (see "Status of the other repos"). Read this whole file before changing code.

---

## 1. Goal

Two sensors on the Raspberry Pi now report data the app should show:

| Sensor | What it measures | App feature |
|---|---|---|
| DS18B20 probe | **Water temperature**, °C | A metric card and a history chart |
| DFRobot SEN0204, mounted at the overflow height | **Water level**, boolean: `true` = water has reached the sensor, i.e. the reservoir is overflowing | An in-app **overflow alert**: a popup, a dashboard banner, a status card and a list tag |

The alert is **in-app only**: it shows while the app is open. Push notifications are a later phase and out of scope.

**Do not break existing features**, in particular **login/logout**. The overflow popup and banner belong inside the authenticated part of the app: show them only when the user is logged in and sensor data has loaded.

---

## 2. Data contract

### Supabase table `sensor_readings`

| Column | Type | Meaning |
|---|---|---|
| `recorded_at` | timestamptz | Time of the reading |
| `ph` | double precision | pH |
| `ec` | double precision | mS/cm |
| `temperature_c` | double precision | **Air** temperature, °C |
| `humidity` | double precision | % RH |
| `light_intensity` | double precision | lux (sensor not built yet, usually `null`) |
| `co2` | double precision | ppm |
| `water_temp` | double precision | **Water** temperature, °C. The column exists already. |
| `water_level` | **boolean** | `true` = overflow. **The column may not exist yet; see below.** |

**Any value may be `null`**, meaning "no reading" (sensor missing, failed, or not wired). Never treat `null` as 0 or `false`: show "—".

**`water_level` needs this SQL run once in the Supabase SQL editor.** The app's publishable key can't alter tables, so the user has to do it:

```sql
alter table sensor_readings add column if not exists water_level boolean;
```

Until it's run, `water_level` is simply absent from rows, so the app must handle `undefined` the same as `null` and show "no data". Check whether it exists with:

```
GET https://<project>.supabase.co/rest/v1/sensor_readings?select=water_level&limit=1
```

If the column is missing, this returns error `42703`.

### Bluetooth LE fallback (only if this frontend has BLE sync)

The Pi's BLE header now lists 9 columns. The new ones are appended last, so existing positions don't move:

```json
{"t":"hdr","cols":["recorded_at","ph","ec","temperature_c","humidity","light_intensity","co2","water_temp","water_level"],"n":10,"sensors_ok":true}
{"t":"row","i":0,"v":["2026-10-09T08:54:20.250000+00:00",6.0,1.12,24.0,62.0,null,820.0,19.5,false]}
```

- `water_level` arrives as JSON `true`/`false`/`null`, not 0/1.
- Map BLE values **by the column names in `cols`** (zip `cols` with `v` into an object), then reuse the same row-mapping function as Supabase rows. Don't hard-code positions.
- The full contract is `ble-protocol.md` in both repos; the two copies are identical.

---

## 3. Tasks

Adapt names and styling to `homegrow_frontend`'s existing code. The reference code in section 4 is from `automated_hydroponic_pj5e/src/app/index.tsx`.

### Task A: data model and mapping
1. Add two fields to the app's reading type:
   - `waterTemp: number` (NaN when missing);
   - `overflow: boolean | null`.
2. In the function that converts a Supabase row into a reading, map:
   - `water_temp` → `waterTemp`, with `null`/`undefined` becoming NaN;
   - `water_level` → `overflow`, with `null`/`undefined` becoming `null`. Accept `true`/`false`, and `1`/`0` defensively.
3. Make sure the Supabase query selects these columns. If it uses `select("*")` there's nothing to do.

### Task B: water temperature display
1. A **Water Temperature** metric card, grouped with the water chemistry values (pH, EC):
   - value to 1 decimal place, unit `°C`;
   - optimal range **18–22 °C**, with reference lines at 18 and 22 on its mini chart.
2. A **Water Temperature (°C)** chart on the history screen, with axis range 10–30 and reference lines at 18 and 22.
3. If the current card says just "Temperature", relabel it **Air Temperature** so the two aren't confused.
4. Missing values show "—", and charts skip non-finite values. An SVG path containing `NaN` breaks the chart.

### Task C: water level status card
A **Water Level** card in the water chemistry group, with no chart:

| `overflow` | Value shown | Badge | Colour |
|---|---|---|---|
| `null` | — | NO DATA | muted |
| `false` | Normal | OK | primary / green |
| `true` | High | OVERFLOW | danger / red |

### Task D: dashboard overflow banner
When the **latest** reading has `overflow === true`, show a red banner at the top of the dashboard:

> **⚠ Overflow detected**
> Water reached the overflow sensor at {HH:MM} ({N min ago}). Check the reservoir and stop any filling.

The time is when the **current** overflow began: the earliest reading in the unbroken run of `overflow === true` readings that ends at the latest one. See `overflowSince` below.

### Task E: list tag
On each system's card in the home or list screen, show a red **⚠ OVERFLOW** tag when that system's latest reading has `overflow === true`.

### Task F: one-time popup
Use React Native's `Alert.alert` at the top level of the authenticated app, so it fires on any screen:
- Fire when a system's latest reading **newly** becomes an overflow.
- Don't fire again on every refresh while it's still overflowing.
- Fire again if the overflow clears and later comes back.
- If several systems newly overflow at once, fire one popup listing them all.
- Title: `⚠ Overflow detected`. Body: `{names}: water has reached the overflow sensor. Check the reservoir and stop any filling.`
- Don't fire before login, or for a logged-out user. On logout, reset the "already alerted" set, so the next login alerts again if the overflow is ongoing.

### Task G: BLE (only if this frontend has BLE sync)
If BLE rows go through the shared row mapper by column name (section 2), Task A covers this. Otherwise, add `water_temp` and `water_level` to the BLE mapping.

---

## 4. Reference implementation

From `automated_hydroponic_pj5e/src/app/index.tsx`, type-checked with no errors. Adapt to the target codebase.

```ts
// Reading type: add these fields
waterTemp: number; // water temperature, °C (NaN = no reading)
overflow: boolean | null; // water at the overflow sensor; null = no reading

// null/undefined means "no reading", shown as "—", rather than 0
function toNum(value: unknown): number {
  return value === null || value === undefined ? NaN : Number(value);
}

// Booleans arrive as true/false; accept 1/0 too in case a row was written as a number
function toBool(value: unknown): boolean | null {
  return value === null || value === undefined ? null : value === true || Number(value) === 1;
}

// In the row mapper:
waterTemp: toNum(row.water_temp), // water temperature in °C ← water_temp
overflow: toBool(row.water_level), // overflow ← water_level (true = water at the overflow sensor)

// When the current overflow began, or null if the latest reading isn't an overflow.
// `readings` is oldest first.
function overflowSince(readings: SensorReading[]): number | null {
  let since: number | null = null;
  for (let i = readings.length - 1; i >= 0 && readings[i].overflow === true; i--) {
    since = readings[i].timestamp;
  }
  return since;
}

function waterLevelStatus(overflow: boolean | null): { label: string; color: string; value: string } {
  if (overflow === null) return { label: "NO DATA", color: COLORS.mutedForeground, value: "—" };
  if (overflow) return { label: "OVERFLOW", color: COLORS.danger, value: "High" };
  return { label: "OK", color: COLORS.primary, value: "Normal" };
}

// Display helper so missing numbers show "—" instead of "NaN"
function fmt(val: number, decimals = 2) {
  return Number.isFinite(val) ? val.toFixed(decimals) : "—";
}
```

One-time popup. Put it in the top-level component **before any early `return`**, to respect the Rules of Hooks:

```tsx
// Systems already alerted are remembered until their overflow clears, so each overflow alerts once.
const overflowAlertedRef = useRef(new Set<string>());
useEffect(() => {
  const overflowing = systems.filter((s) => s.readings[s.readings.length - 1]?.overflow === true);
  const newlyOverflowing = overflowing.filter((s) => !overflowAlertedRef.current.has(s.id));
  overflowAlertedRef.current = new Set(overflowing.map((s) => s.id));
  if (newlyOverflowing.length > 0) {
    Alert.alert(
      "⚠ Overflow detected",
      `${newlyOverflowing.map((s) => s.name).join(", ")}: water has reached the overflow sensor. Check the reservoir and stop any filling.`
    );
  }
}, [systems]);
```

In `homegrow_frontend`, also gate this on the logged-in state, e.g. return early when there's no session, and clear `overflowAlertedRef.current` on logout.

Banner and card styles used in the reference app (dark theme):

```ts
alertBanner: { borderWidth: 1, borderRadius: 6, padding: 12, marginBottom: 14, gap: 4, backgroundColor: COLORS.danger + "18", borderColor: COLORS.danger },
alertTitle: { fontSize: 12, fontWeight: "700", letterSpacing: 1, textTransform: "uppercase", color: COLORS.danger },
alertBody: { fontSize: 12, lineHeight: 17, color: COLORS.foreground },
```

**Related gotcha:** Postgres timestamps can carry microseconds (`.250000`). Android's JS engine (Hermes) may fail to parse more than 3 fractional digits. If the frontend parses `recorded_at` with `new Date(...)`, trim the fraction first: `value.replace(/(\.\d{3})\d+/, "$1")`.

---

## 5. Status of the other repos (don't redo this)

**`HydroponicPiLogic` (Pi), branch `ble-water-temp`:**
- **Committed (`2a03750`):** `water_temp` added to the BLE columns.
- **Not committed yet:**
  - `water_level` added to `config.REMOTE_COLUMNS`;
  - new `BOOLEAN_COLUMNS` and `remote_value()` in `config.py`, which turn the stored 0.0/1.0 into `true`/`false` for both `sync.py` and BLE;
  - `water_level` appended to the BLE `COLUMNS`;
  - schema note and SQL in `pi/supabase_schema.sql`, and a `PROGRESS.md` entry.
- **Deploy order:** run the SQL above **before** deploying this Pi code. Otherwise every Supabase insert fails, because of the unknown column.

**`automated_hydroponic_pj5e` (reference app):** all of the above is implemented there and type-checks. It's uncommitted.

---

## 6. Acceptance checks

1. The type check passes (`npx tsc --noEmit`), and login/logout still work.
2. **Before the column exists, or with `null` data:** the Water Level card shows "—" / NO DATA, with no popup, banner or "NaN" anywhere.
3. **With a real overflow** (see testing below):
   - the popup appears once;
   - the banner shows the start time;
   - the card shows High / OVERFLOW;
   - the list tag appears.

   On the next refresh, with the overflow still ongoing, there's **no** second popup.
4. **When the overflow clears** (latest reading `false`): the banner and tag disappear, and the card shows Normal / OK. A later overflow pops up again.
5. **Water temperature:**
   - the card shows the value or "—";
   - the history chart renders;
   - "Air Temperature" and "Water Temperature" are clearly separate.
6. **Logged out:** no overflow popup appears.

**Testing without a wet sensor.** These write to the **real** table, so ask the user first and delete the row afterwards.

```sql
insert into sensor_readings (recorded_at, water_level, water_temp) values (now(), true, 19.5);
-- after testing:
delete from sensor_readings where water_level is true and recorded_at > now() - interval '1 hour';
```

---

## 7. Caveats to pass on to the user

- **The sensor is unverified on the bench.** Some SEN0204 modules output an inverted signal. Confirm by hand that water at the sensor reads `true`.
- **The alert reacts to a single reading.** The Pi doesn't yet debounce readings or cut the pumps on an overflow. Those are planned, along with push notifications through a Supabase `alerts` table, an Edge Function and Expo push.
- **Data arrives on the app's refresh interval** (5 minutes in the reference app), so the alert can lag the physical overflow by that much.
