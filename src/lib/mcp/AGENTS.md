# Agent integrations
- MCP tools are read-only and use OAuth-verified caller clients plus existing module/branch RLS; never use privileged clients or accept caller identity as input — integrations cannot widen app access.
- SDK-generated routes stay generated; browser tools stay in their owning screen and share its filter validation — remote tools cannot inspect browser-local state.