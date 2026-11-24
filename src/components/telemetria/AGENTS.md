# src/components/telemetria rules (browser-safe modules live in src/lib)

- Telemetria: alert catalog, consequence plan (gravidade × reincidência) and window are editable tables; recurrence/measure rules live only in browser-safe `telemetria`; tratativas are append-only and supplier API events must upsert by `externo_id` — one tested rule for manual and API events.
