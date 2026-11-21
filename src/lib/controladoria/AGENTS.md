# Controladoria
- Keep imports as immutable workbook snapshots plus original bytes, scoped by module permission and contract filial; never write imported figures into operational finance, contracts, payroll or maintenance tables — preserves provenance and prevents double counting.
- Read cached workbook values without recalculating formulas or following external links; errors and missing values stay null and source coordinates remain available — uncertain data never becomes zero or a certified accounting result.
- Read uploaded workbooks again on the server and deduplicate by SHA-256 + contract + module; every retry returns the existing immutable import — client previews cannot forge stored figures or duplicate imports.
- Review decisions are append-only events through an authenticated RPC with module/filial checks and optimistic versions; approval records a disposition, never fixes workbook values — preserves evidence and prevents silent overwrites.
