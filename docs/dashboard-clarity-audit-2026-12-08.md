# Dashboard clarity and conference audit

## Implemented research changes

- **Every conference, rather than a binary SEC flag.** Named FBS and FCS conferences, independent schools and lower divisions use a dated SportsDataverse membership archive. FCS has its own subdivision rollup. A player's pre-NFL school alignment and the school's current alignment are separate selections, so realignment does not rewrite history.
- **Six explicit counting units.** Unique players ever rostered, completed weekly roster appearances, current roster, trade acquisitions, successful pickups and draft selections. The draft cohort includes all 528 completed selections, including 288 startup selections; historical departures also establish prior roster membership before the first saved lineup. Actual Sleeper draft dates support age-at-draft calculations. Manager totals deduplicate within that manager; the league-wide unique view deduplicates across managers. Unknown backgrounds remain in the percentage denominator.
- **Comparison and scoring.** Every group's count, share, league share and percentage-point lean are visible. Recorded starts and starting points connect conference backgrounds to actual lineup contributions in historical roster views.
- **Interpretable preferences.** Distinct schools, top-three-school concentration, position percentages, observation-date ages and under-25 shares supplement conference percentages. Repeat acquisitions and distinct player trades with each partner have separate views and definitions. Seasonal comparisons use the same counting unit.
- **Ongoing collection.** Daily research collection refreshes entry-year metadata and conference memberships alongside the existing transaction and lineup archives. A failed or conflicting source cannot silently replace the membership archive with a tiny partial response.

## Route and section review

Each destination below has purpose, how-to-read and how-to-use guidance. Full definitions are searchable at `/help`. Shared section descriptions are visible without opening an information icon. Known metric labels offer an inline explanation.

| Area | Problem addressed / implemented change |
|---|---|
| My roster | Explain player versus pick capital, lineup versus depth; label shopping/holding signals and market disagreements directly. |
| League values | Explain total capital and price movement versus roster changes; name starter leaders and movers in familiar terms. |
| Team profile | Explain market-value starters versus total roster, depth and future picks through page guidance and metric definitions. |
| Player market board | Clarify ownership, market points, price changes and profile navigation. |
| Player profiles | Describe price range, NFL scoring and ownership as separate timelines; clarify that manager points require actual starts. |
| Trade finder | Explain roster fit versus package price balance, selected-team perspective and the exact give/get assets. |
| Trade results | Explain then/current time lenses, package comparisons and lineup benefit as distinct outcomes. |
| Transactions | Explain completed events and direct outcome questions toward trade results and tendencies. |
| Draft results | Explain at-draft/current grades, the next-four-picks comparison and per-pick calculation disclosure. |
| Weekly projections | Shorten the visible input description; explain kickoff locks, final scoring and expandable source comparisons. |
| Player outlook | Replace model jargon in headings with model/market comparisons, recent scoring leaders and forecast status; keep technical model details in the methods area. |
| Team outlook | Explain starter needs, surplus and roster depth, with guidance for finding a trade partner. |
| Trade lineup impact | Explain why total market-value gains can differ from usable starting-lineup gains. |
| Waivers | Explain available-player role, dynasty value, weekly scoring and bidding budget. |
| Market insights | Explain peak gaps and rebounds; shorten repeated historical holding/selling qualifications while retaining the central methodology and missing-value states. |
| Manager tendencies | Rebuild into colleges/conferences, roster/age, returning players, trading partners and seasonal change; make units and filters explicit. |
| Pick trade outcomes | Rename the outcome selector and evaluation headings; retain the success rule, evidence bounds, pending outcomes and central methods rather than repeating sample disclaimers. |
| Team value history | Explain saved snapshots versus price changes and roster changes. |
| Historical ownership | Explain ownership, transaction-time prices and present-day values as different records. |
| Combined research report | Explain dated report checkpoints and navigation to current supporting views. |
| Research source tables | Explain row grain and identity/date joins before combining tables. |
| Downloads | Explain workbook sheet units, source dates and stable IDs. |
| Refresh results | Explain source collection versus snapshot publication and how to investigate the latest error. |
| Data health/settings | Explain identity mapping, freshness and unresolved inputs; preserve actionable warnings. |

The route guides do not change established trade, pick-outcome, draft-grade or forecast formulas. New calculations in this release are concentrated in the expanded tendency cohorts, distributions and league comparisons. Real missing values, stale-data errors and pending follow-up remain visible when they affect an action; general coverage qualifications live in the methods disclosure.

## Source and validation

SportsDataverse school-season membership and alias release tables are credited in the interface and archive (CC BY 4.0). Entry season uses nflverse rookie/draft metadata or Sleeper's explicit rookie year. Normalized GSIS/ESPN identities and exact name/birth-date matches resolve cross-provider gaps; stale IDs cannot attach a differently named player. The refreshed archive resolves entry years for 933 of 941 player identities. No nearby conference year is guessed when the exact season is absent. Final listed college is distinct from a complete transfer history.

Validation covers historical realignment, named FCS membership and FCS-to-FBS transitions, lower-division missing seasons, unique versus weekly denominators, unknown percentage totals, previous-year returns and route/definition coverage. Deployment checks include full library tests, lint, typecheck, production build, live API distributions and desktop/mobile interaction.

Production verification confirmed 941 unique historical roster identities, 528 completed draft selections (288 startup), all conference/subdivision groups, and manager/period/counting-unit filters. Desktop and 390px mobile interactions, the searchable glossary, page reading guides and inline metric explanations were checked. Final load checks exposed a server/browser timezone mismatch in the two research methods panels; their timestamp dates now explicitly use Eastern time, with UTC and Pacific regression checks. SMU/Southern Methodist and UTSA/Texas-San Antonio are normalized so school totals and concentration do not split the same institution.
