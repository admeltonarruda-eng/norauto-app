# src/components/telemetria rules (browser-safe modules live in src/lib)

- Telemetria: alert catalog, consequence plan (gravidade × reincidência) and window are editable tables; recurrence/measure rules live only in browser-safe `telemetria`; tratativas are append-only and supplier API events must upsert by `externo_id` — one tested rule for manual and API events.
- Power Fleet day imports use lossless int64 parsing, explicit event-type classification and unique plate/filial matching; ignoreDuplicates preserves settled events, unknown mappings remain pending. The shared task query reads open occurrences; treatment is atomic through telemetria_registrar_tratativa and never applies automatic penalties.
