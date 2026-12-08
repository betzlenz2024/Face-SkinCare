# CI

Isang job lang: `npm run verify` (typecheck · lint · copy:check · test) tapos
`npm run build`.

## Bakit ito nandito

- Nahuli ng `tsc` ang isang sirang file noong na-edit ito gamit ang AST
  offsets, pero huli na — pagkatapos ng commit. Ang CI ang pipigil doon.
- Ang migration test (pglite) ay nagpapatakbo ng totoong SQL. Kung may
  nabago sa `supabase/migrations/`, dito mahuhuli kung nasira ang RLS,
  grants, o RPC.
- Ang `copy:check` ay pumipigil sa malalim na Tagalog na muling pumasok.

## Pagpapatakbo sa local

```bash
npm run verify   # lahat
npm test         # test lang
npm run test:watch
```
