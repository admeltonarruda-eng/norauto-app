# Financial presentation rules

- Crisis/demo views must switch at a presentation boundary that unmounts operational children; never feed fictional rows to existing mutation/import components — keeps demos from writing financial records.
- New `/financeiro/*` crisis routes inherit the existing module guard and use the authorized financial hook; preserve the original cash-flow calculations and mirrored spreadsheet rows — avoids a second permission or accounting system.
- Crisis simulation math lives in browser-safe `financeiro-furacao`; fictional portfolio/history and aging helpers live in `financeiro-demo`, both tested — keeps calculations deterministic and presentation-only overlays auditable.
- Saved crisis scenarios are local snapshots segregated by authenticated user, company, branch scope and source; restore only within that scope and never mutate the operational database — avoids mixing real and demo scenarios.
- Guided crisis exercises use an independent literal portfolio and the existing simulation engine, mounted only in demo with React-only progress/history — prevents training steps from receiving or persisting operational data.