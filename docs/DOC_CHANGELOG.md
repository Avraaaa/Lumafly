# Documentation Update Changelog

## Updated docs created

- `IMPLEMENTATION_ROADMAP_UPDATED.md`
- `FEATURE_SPEC_UPDATED.md`
- `DATAFLOW_UPDATED.md`
- `ARCHITECTURE_UPDATED.md`
- `DESIGN_DECISIONS_UPDATED.md`

## Main changes

1. Added enriched product data requirements: original/current price, stock, expiry, category, color, images, SKU, views, reviews, rating, recent sales, and discount percentage.
2. Added product edit bug fix as a high-priority roadmap item.
3. Added customer behavior and chat-context analytics.
4. Added SKU + feature-topic extraction from customer conversations.
5. Added campaign attribution with UTM/`cc_campaign`, conversions, ROI, ROAS, and baseline comparison.
6. Added Daraz/Pickaboo scraper integration plan.
7. Added scraped product normalization and vectorization.
8. Added hybrid similarity matching engine.
9. Added pricing engine upgrade using customer analytics, competitor matches, margin, stock, expiry, and recent sales.
10. Added marketing engine upgrade using product behavior, chat feature topics, customer segments, inventory, expiry, and campaign performance.
11. Added expiry-specific inventory logic.
12. Added finance calendar, cash flow timeline, expense schedule, campaign budget timeline, and export ideas.
13. Added email/WhatsApp notification provider plan.
14. Added Bangla rendering and localization fixes.
15. Moved admin roles and permission management near the end.
16. Moved UI improvement and demo polish to the final phase.
17. Updated architecture away from older 256-dim/Gemini embedding language and toward local 384-dim embeddings plus Groq generation.

## Recommended replacement mapping

| Current doc | Replace/update with |
|-------------|---------------------|
| `docs/IMPLEMENTATION_ROADMAP.md` | `IMPLEMENTATION_ROADMAP_UPDATED.md` |
| `docs/FEATURE_SPEC.md` | `FEATURE_SPEC_UPDATED.md` |
| `docs/dataflow.md` | `DATAFLOW_UPDATED.md` |
| `docs/architecture.md` | `ARCHITECTURE_UPDATED.md` |
| `docs/decisions.md` | `DESIGN_DECISIONS_UPDATED.md` |

## Notes

- The roadmap intentionally prioritizes correctness and intelligence before roles and UI.
- Admin roles and UI polish are last because they depend on stable modules and reliable business data.
- Numeric business fields remain relational; vector embeddings are used for semantic search, matching, clustering, and explanation.
