# Kinmel warehouse product decisions

Reviewed 16 December 2026. This release extends a single pickup warehouse and the existing case-SKU catalogue.

## Why these features

| Decision | Evidence and fit | Value and effort |
| --- | --- | --- |
| Explain stock with three quantities and the orders behind them | Shopify distinguishes on hand, committed and available and keeps a reasoned adjustment history. At Kinmel, showing the exact pickup that claimed a case gives staff a direct way to resolve shortages. [Shopify inventory states](https://help.shopify.com/en/manual/inventory-and-locations/fundamentals) · [Shopify adjustment history](https://help.shopify.com/en/manual/inventory-and-locations/adjusting-inventory/adjustment-history) | High value, medium effort. Implemented. |
| Give receiving, stocktake and removal separate actions | Receiving adds cases, a physical count replaces the bin count, and damage removes cases with a reason. A stocktake checks the previous count to avoid overwriting a newer change. [Shopify quantity adjustments](https://help.shopify.com/en/manual/inventory-and-locations/adjusting-inventory/adjusting-inventory-quantities) | High value, medium effort. Implemented. |
| Prioritise short orders and show the pickup's next state | Fresho puts order handling and picking together. Shopify's pickup flow distinguishes preparation, ready and collected. Kinmel adds a shortage queue and connects each short line to the linked stock record. The buyer can refresh a status reached directly after checkout. [Fresho wholesale operations](https://www.fresho.com/au/operations) · [Shopify pickup workflow](https://help.shopify.com/en/manual/sell-in-person/shopify-pos/order-management/pickup-in-store-for-online-orders) | High value, medium effort. Implemented. |
| Use a side-by-side inspector where there is room | Apple's split-view guidance recommends a single pane for compact windows and a persistent selection in wider views. Kinmel keeps the stock detail visible beside the catalogue on desktop and uses a full-width detail on phone and smaller tablets. [Apple split views](https://developer.apple.com/design/human-interface-guidelines/split-views) | High daily usability, low effort. Implemented. |
| Start with per-SKU reorder points | Demand- or revenue-weighted stock prioritisation is useful once the sales history is representative. A threshold is visible and editable during stock review. The demo uses five available cases as the initial point for each SKU. [Shopify ABC inventory analysis](https://help.shopify.com/en/manual/inventory-and-locations/fundamentals/abc-analysis) | Medium value, low effort. Implemented. |
| Evaluate automated purchasing and barcode scanning after the warehouse pilot | Automatic reorder quantities depend on verified supplier lead times, minimums and sales velocity. Barcode scanning depends on reliable identifiers for the sellable case or unit. Product and bin search cover the demo catalogue today. | Potential value, higher integration effort. Pilot with real data before changing the workflow. |

## How stock moves

- **On hand** is the count in picking stock. Confirming a pickup's supplied quantities removes those cases from picking stock and records that movement against the order.
- **Reserved** is requested stock for open pickups. Older orders get first claim. A physical stocktake can expose a shortfall. The Inventory view identifies the affected order and the number of cases short.
- **Available** is on hand less reserved, floored at zero. The shortage count describes the uncovered commitment. On-hand changes in the stock form, catalogue and order confirmation appear in the stock activity. Earlier catalogue counts provide the starting position for this release.
- **Collected** records the handover. The order's invoice and stock deduction were created at supply confirmation.

## Pilot checks

Time the same staff member finding a pickup, identifying the short SKU and recording a supplier receipt before and after the change. Check whether staff can explain the three stock quantities without help. Validate the result with one complete cycle count and a matched invoice. Use those results, plus buyer enquiries about pickup readiness, to decide whether more automation would save meaningful work.

[Automated checks, local timings and screen captures](VALIDATION.md)
