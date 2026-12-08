# Manager tendencies and pick trade outcomes implementation plan
**Goal:** Reveal acquisition preferences and evidence-based pick spending outcomes across the full linked league history.
**Architecture:** Reusable pure cohort engine, historical transaction/profile/calendar data, server market loader and client filtered study pages; visible primary navigation.
**Stack:** Existing Next.js, React, TypeScript, Prisma, Sleeper and nflverse data.
**Spec:** docs/superpowers/specs/2026-12-08-manager-dna-pick-outcomes.md

## Constraints and review focus
Deduplicate transaction/player acquisition identities. Reject incomplete/self-transferred trades. Join managers by owner IDs across rollover. Unknown metadata is absent from measured denominators. Fixed 365-day cohorts exclude pending trades. Missing weeks never equal zero starts. First disposal ends credit including same-week/midseason disposal. Multiasset prices are not attributed to each pick. Appreciation is not realized profit. Conflicting or post-boundary quotes are excluded.

- [ ] Recover successful historical acquisitions and player metadata/calendar with source provenance; extend scheduled collection.
- [ ] Add and test pure tendency aggregation and pick-perspective classification, ownership/lineup boundaries, denominator and flip rules.
- [ ] Add live historical market server adapter and source-aware study APIs/pages with season/team/round/channel/package filters, charts and evidence tables.
- [ ] Replace navigation with accessible visible tabs and a descriptive research menu.
- [ ] Run full tests, lint, typecheck, production build; inspect real production cohorts and desktop/mobile navigation; correct any gaps.
- [ ] Merge tested release, deploy, verify new production routes and error logs.
