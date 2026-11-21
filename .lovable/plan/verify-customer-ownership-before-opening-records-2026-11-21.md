# Verify customer ownership before opening records

## Scope
Fix only the selected customer-access security finding. Entering a listed email address or telephone number must not grant access to customer vehicles, service orders or requests.

## Approval required
This changes the customer access experience: customers must enter a short-lived code sent to a registered email address before viewing records. Existing sessions issued without verification will no longer open records. Customers without a usable registered email can still submit requests without registration, but cannot open the private customer panel.

Approval of this plan explicitly authorizes that access change only; it does not authorize any other finding or business-rule change.

## Implementation
- Send a verification code only to an email already registered for the contract of the vehicle identified by the QR.
- Validate the code on the server, bind proof to that QR, contract and registered email, and consume it once before issuing a session.
- Store only hashed codes with expiration; never return or log codes or expose verification records to visitors or ordinary app users.
- Require verified session provenance on every existing customer-session read and action. Reject legacy unverified sessions without deleting historical records.
- Add the code-entry step and friendly errors to the existing QR page. Preserve requests without registration and existing function signatures; add dedicated verification functions where needed.
- Reuse the existing app-email service. Failed or suppressed delivery must never grant access.

## Files and reasons
- `src/lib/area-cliente.functions.ts`: remove authorization by contact match and enforce verified sessions.
- `src/routes/c.$token.tsx`: present the verification step.
- New verification helper and tests in `src/lib/`: expiry, binding and one-time verification.
- New dedicated email template and `src/lib/email-templates/registry.ts`: send only the customer verification message through the existing helper.
- An additive migration in `supabase/migrations/`: private challenges and verified session provenance, with explicit grants and row-level protection.
- Integration tests under `tests/`: verify access cannot be obtained from contact information alone.
- `AGENTS.md` and `README.md`: document the scoped access invariant and customer experience.

## Verification
Test contact match without code, incorrect/expired/reused code, another contract or QR, changed registered email, legacy sessions, delivery failure and successful verified access. Check the code-entry screen on mobile and requests without registration. Use isolated test data and safely remove it.

After the implemented fix passes verification, mark only the selected finding as fixed using the finding-management tool. Do not fix, ignore or change the status of any other finding.

## Not changed
No renamed tables, columns, API fields or existing signatures; no changes to finance, payroll, Controladoria, internal role/branch access, customer contract values or maintenance workflow rules.