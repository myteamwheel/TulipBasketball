# Market Insights Implementation Plan
**Goal:** Publish live player targets and evidence-based ownership decisions.
**Architecture:** Pure tested analysis functions, server loader combining validated sources, client filtering and tables. Existing collection supports continuing observation.
**Stack:** TypeScript, Next.js, React, Prisma.
**Spec:** docs/superpowers/specs/2026-12-08-market-insights-design.md

## Constraints and review focus
No invented prices, no future observations, calendar dates do not establish intraday ownership, no stale prices in target rankings, unknown ages excluded only when age filter active. Sale outcomes require completed horizons and nearby prior quotes. Weekly starts count recorded points, missing weeks remain missing. Ownership comparisons expose sample size and are not complete lifetime rankings.

- [ ] Add pure analysis and tests for windows, age boundaries, conflicts, quote maturity, ownership and missing prices.
- [ ] Add server data assembly from roster, price archives, profile birth dates, ownership, completed matchups and manager identity.
- [ ] Add responsive Market Insights with target ranking, peak/low recovery and owner/lineup/sale views and navigation.
- [ ] Run tests, lint, typecheck and production build; inspect rendered desktop and mobile views.
- [ ] Commit, merge, deploy and verify live page and functionality.
