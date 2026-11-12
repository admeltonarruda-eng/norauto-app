# src/routes rules

- In route options, never reuse one component identifier for several of `component`/`pendingComponent`/`errorComponent` (use distinct exports) — the route code-splitter drops the shared binding and breaks SSR and the client bundle.
