# Fixture Contract

Both fixture stores are normal server-rendered routes and must be audited through the same safe-fetch and parser path as external targets.

## Northstar Supply — /fixtures/good

The page represents one product and must include:

- Product name, description, brand, SKU, price, currency, availability, canonical URL, and product image
- Valid Product JSON-LD with Offer, shipping details, return policy, and aggregate rating
- Open Graph product facts matching JSON-LD
- Visible specifications, size/variant choices, shipping cutoff, gift message option, returns link, review count, quantity control, and add-to-cart form
- A same-origin fixture cart endpoint or in-page execution marker that Agent A may inspect only when the server-derived execution state is `owned-fixture`

## Fogline Goods — /fixtures/broken

The page intentionally exposes human-facing but machine-hostile signals:

- Product name only as visible text
- Price and variant hidden in generic containers without machine-readable metadata
- No Product JSON-LD, canonical, availability, shipping cutoff, gift option, review count, return link, or explicit add-to-cart form
- Ambiguous button copy and contradictory stock text
- Optional `?regressed=1` removes one additional fact so re-scan comparison is demonstrable

## Expected outcome

The good fixture should score at least 85 on both headline scores with no critical findings. The broken fixture should score below 55 on both scores with at least six findings spanning comprehension, transaction, reachability, trust, and semantics.

Static engine tests may use embedded HTML strings matching this contract. Live fixture smoke tests are required after Vercel deployment.
