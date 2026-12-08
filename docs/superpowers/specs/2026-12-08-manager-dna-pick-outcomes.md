# Manager tendencies, pick trade outcomes and navigation
User authorized planning, implementation and deployment in one pass.

## Approach
Extend existing historical trade/ownership/market stores and scheduled archives. A static report would stop improving; a separate system would duplicate identities and collectors. Use pure tested analyses with responsive dedicated pages. Keep existing calculators and valuations.

## Navigation
All screen sizes get a wrapping primary tab list: My Roster, Trade Results, Find Trades, Market Insights, Weekly Projections, Waiver Targets, Team Outlook, Draft Results, Manager Tendencies, Pick Trade Outcomes. Additional research/settings use a descriptive More Research & Data menu with one-sentence descriptions. Every important destination is directly visible; no horizontal hidden primary destinations. Handle overlapping routes with exact matches.

## Manager tendencies
Use completed transactions across the linked league seasons, canonical owner IDs (never roster numbers across seasons), and successful waiver/free-agent moves plus trades. Show repeat acquisitions of the same player, college affinity, SEC at NFL entry (Texas/Oklahoma count only for the 2025 draft class onward), positions, mean/median acquisition age and under-25 share relative to the league, partner networks, yearly trends, and position mix/college mix in completed weekly rosters. Distinguish current listed college metadata from a full transfer history. Null birth dates and college conference ambiguity stay unknown. Show counts/denominators and seasonal/channel filters. Repeated refreshes must not multiply transactions or roster weeks.

## Pick study
Unit: one manager's completed trade perspective that sends one or more picks and receives one or more players. Exclude pick-only swaps. Track own-origin versus all picks, round 1/2/3/4+, pure picks-for-players versus mixed packages. One row per perspective; a mixed-round trade appears once in each involved round and is not additive across round groups. Do not allocate the full received package to each individual pick.

Default fixed one-year horizon, with pending recent trades separate. Also offer entire first ownership stints across seasons for the ever-contributed question; closed-tenure rates exclude packages with any ongoing first stint, while those active players’ observed contributions remain visible. Follow acquired players only through their first continuous ownership stint, across season/league rollover using canonical owner identity; first verified trade/drop ends the stint. Do not credit reacquisitions. Count verified weekly lineup starts and fantasy points, never bench points. Any positive start is a low bar, not payoff. Meaningful use = at least 100 actual lineup points or eight starts. Show a different rate for each outcome and exact numerators and denominators.

Price opportunity = at least 10% and 250 KTC points above the then-available acquisition quote while still owned in the first year. Sparse history establishes observed opportunities only; it cannot prove none occurred. Realized cost recovery = isolated resales of received players, without extra outgoing collateral, whose fully priced incoming packages cumulatively recover the original full outgoing package cost in raw KTC points. No converted expert estimates or missing quote zeros. Mixed resales and missing valuations remain unknown. Appreciation is distinct from a realized flip.

Defined payoff = meaningful use OR verified full cost recovery. Classified negatives require full relevant weekly coverage and known resale disposition/cost evidence; unknown/pending trades stay out of the assessed denominator. Also show supported-success / all mature eligible perspectives as a conservative confirmed floor, never a league population success estimate. A market point is not a fantasy point or dollar. This is descriptive retrospective evidence, not a causal claim that the pick itself paid off.

## Continuing capture
Preserve complete transaction lists (including nontrade successful moves) in league-history refresh; retain the existing trade-only collection for compatibility. A bundled dated recovery archive fills historical transaction coverage. Daily completed matchup archive and live market observations extend future analyses. Ship a source-backed limited player metadata and regular-season calendar archive; refresh via the existing daily archive workflow. Record capture dates and explicit evidence gaps. No destructive database operations or new schema migration.
