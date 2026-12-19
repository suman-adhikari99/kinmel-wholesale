# Kinmel Bazaar Wholesale validation

Buyer catalogue validation ran on 13 December 2026, admin validation on 14 December, and tablet and mobile seller validation on 15 December in Australia/Sydney. The prototype used 5,244 deterministic grocery SKUs, Node 24.11.1, SQLite and Chromium on an Apple M4 Mac with 16 GB RAM. The browser suite launched the compiled application against a fresh in-memory database. The local interactive preview uses a persistent database.

## Regression audit · 17 December 2026

The compiled prototype passed 29 domain and HTTP tests and 22 Chromium scenarios. Mutating checks used isolated SQLite data. The local preview passed read-only checks of the seller overview, order detail, inventory, catalogue, GST workspace, buyer catalogue and PDF endpoint. Rendered phone and tablet screens were inspected.

| Area | Verified after fixes |
| --- | --- |
| Stock and picking | Price edits preserve new stock receipts. Conflicting counts show the live count. Changed stock or order items refresh an open pickup and prevent invoicing stale quantities. Reservations reconcile, bins sort numerically and retries keep one result. |
| Seller search and contact | Catalogue and inventory wait for the current search before making rows selectable. Order contact and account edits preserve changes made to other fields in a separate tab. |
| Buyer | The current cart receives its own quote, refreshed pickup status survives navigation, and the latest reorder selection wins. Invoice status refreshes on entry. Drafts enforce the 250-SKU limit, and CSV review waits for the file to load. |
| Billing | Payment and credit retries deduplicate. Credit-only settlements show as credited. A long invoice and credit note were rendered and inspected for text overflow. |

With 5,244 SKUs, the warm localhost API measured 15.3 ms p95 for sequential search, 71.2 ms p95 for groups of ten simultaneous searches and 3.5 ms p95 for reviewing a 200-SKU paste. Browser debounce and internet latency are outside these measurements.

Live authentication, payment collection, BAS lodgment and accounting-provider connections remain production work. Concurrent edits to the same buyer draft use the most recent save. The current PDF font cannot render Devanagari.

## Build and domain checks

The initial `npm run build` completed successfully. At that stage, `npm test` passed all 17 domain and HTTP tests.

| Check | Observed result |
| --- | --- |
| Catalogue and search | 5,244 distinct SKUs. Brand, SKU, Nepali and Indian aliases, misspellings, sizes and case dimensions returned relevant products. |
| Category discovery | Category and brand facets reflect the query. The available-stock filter excludes stock reserved by submitted orders. A seller-created category becomes visible to buyers when an active SKU is assigned. |
| Bulk SKU entry | Duplicate pasted SKUs combined into a single draft line. Review applied contract and volume pricing and separated stock shortages, out-of-stock items, unknown SKUs and malformed rows. Preview left the saved draft intact. |
| Pricing and stock | The API applied contract prices and volume tiers to estimates. Stale case prices and unavailable cases returned conflicts. |
| Draft and account records | Drafts persisted on a server restart. The API filtered orders and invoices by the supplied demo customer ID. |
| Concurrent order submission | Repeating the same key returned one order and reserved inventory once. Separate checkouts could not both claim the same stock. |
| Picker and confirmation | Supplied quantities could be reduced. Confirmation kept the original requested quantities, updated stock, released unused reservations and created exactly one invoice. Zero supply closed the order without issuing an invoice. |
| Finance | GST used integer cents and taxable supplied lines. Payments updated outstanding balances; line credits produced adjustment documents; reminders persisted in the outbox and accounting CSV included posted movements. |
| Bulk catalogue updates | A batch changed prices and inventory atomically. An invalid batch left the unchanged records intact. |
| Compiled origin | The Node server served the built application, deep-link fallback, assets and API on one origin. |

## Browser workflow checks

The initial `npm run test:browser` passed all thirteen Playwright scenarios. They covered admin drill-downs and ledger downloads, scoped search, keyboard suggestions, category and brand filters, a saved draft across refresh, exception-only reorder, saved lists, a full pickup order, a short pick, a mixed-GST invoice, partial payment, PDF access and retry deduplication. Tablet and phone checks verified SKU search, saved picking progress, direct call and email links, an in-order contact edit, order item entry and pickup completion. The product form blocked a missing or unsupported photo, saved a hidden SKU with a valid upload and displayed the photo on the buyer card after publication. The API returned the same photo after reopening the database.

## Warehouse release · 16 December 2026

- The warehouse scenario introduced a counted shortage, opened its stock detail from the affected order, received five cases, and returned to the same order with the shortage cleared.
- The inventory API checks verified order allocation priority, movement history, a stale stocktake conflict, receipt retry deduplication, a damage reason, and the low-stock filter after changing a SKU's reorder point.
- The buyer's pickup tracker opened the submitted order directly from checkout and updated from ready to collected on refresh. Invoice and contact workflows passed on the previous routes.
- Local warm HTTP tests with 5,244 SKUs and 250 pending pickups measured p95 of 10.0 ms for the seller queue, 12.5 ms for a low-stock filter, 19.0 ms for an inventory SKU search and 0.4 ms for inventory detail. Each used 40 sequential samples after warm-up. [Decisions and acceptance measures](WAREHOUSE-WORKFLOW.md)

Manual Chrome checks covered the four seller pages at 320, 390, 768, 1,024 and 1,440 px. The seller smoke also exercised bulk editing, a new account with contract pricing, credits, a queued reminder, and accounting CSV export. On the buyer side, a viewport sweep found no horizontal page overflow, and keyboard checks verified focus in buyer navigation, the cart and native review dialogs. An axe-core spot check returned zero violations for the sampled buyer catalogue, reorder review, seller queue and invoice views under the selected WCAG A/AA and best-practice rules.

## Catalogue performance

`node server/benchmark.mjs` measured warm localhost HTTP requests, including JSON response parsing. Catalogue responses were paged. A search mix included query shapes for aliases, mistakes, brands, packs and exact SKUs.

| Workload | Samples | p50 | p95 | Maximum |
| --- | ---: | ---: | ---: | ---: |
| Browse sequentially | 40 | 6.3 ms | 7.0 ms | 7.4 ms |
| Search sequentially | 120 | 7.0 ms | 8.2 ms | 10.6 ms |
| Search in bursts of 10 | 40 | 67.8 ms | 69.7 ms | 71.3 ms |
| Search with category, brand and stock filters | 40 | 6.5 ms | 8.5 ms | 10.9 ms |
| Review 200 pasted SKUs | 40 | 2.4 ms | 3.2 ms | 7.8 ms |

These figures describe the local server with warm in-memory SQLite and the prototype dataset. The browser also debounces typing by 170 ms. Internet latency, production authentication, physical stock integrations, cold starts and load above ten concurrent search requests remain production measurements.

## Invoice demonstration

In the browser test, two cases of tax-free rice at $76.50 and two taxable drinks at $27.50 produced a $213.50 estimate including $5.50 GST. The picker supplied two rice cases and one drink case. The resulting invoice had $180.50 ex GST, $2.75 GST and $183.25 total. A $20.00 payment reduced the balance to $163.25. The duplicate order submission returned the first order ID.

The [sample invoice](../output/pdf/kinmel-sample-invoice.pdf) is a second seeded example. Its rebranded PDF rendered cleanly in Poppler at 110 dpi. It includes $543.00 ex GST, $2.75 GST, $545.75 total, $120.00 paid and $425.75 outstanding. Its business and tax identifiers are demonstration data. The [research](RESEARCH.md#australian-invoicing-and-accounting) provides the ATO basis and the remaining merchant and finance checks.

## Admin and GST handoff checks

- A test submitted two orders for the same SKU, then reduced stock. The overview assigned the shortage to the later order under the warehouse allocation rule and the out-of-stock KPI matched the catalogue filter.
- A short-pick test issued a mixed-GST invoice on 31 December Sydney time and recorded a payment and credit on 1 January Sydney time. The two periods showed the correct movements. The January CSV included the payment and credit without dating the original invoice into January.
- Browser tests opened the exact pickup from the dashboard, filtered overdue invoices and out-of-stock SKUs, changed the billing chart period, selected the previous month, and downloaded the period-specific CSV. Both admin screens fit widths from 320 to 1,440 px. The live local preview resolves the finance screen and the official ATO handoff.
- ATO lodgment and Peppol network messages were outside the local demo test. The UI displays the provider connection states. [Admin research and regulatory sources](ADMIN-RESEARCH.md)

## Rendered screenshots

| View | Screenshot |
| --- | --- |
| Buyer catalogue, 1,440 × 960 | [Desktop](screenshots/buyer-desktop.png) |
| Buyer catalogue, 834 × 1,112 | [Tablet](screenshots/buyer-tablet.png) |
| Buyer catalogue, 390 × 844 | [Phone](screenshots/buyer-mobile.png) |
| Buyer category directory, 1,440 × 960 | [Desktop categories](screenshots/buyer-categories.png) |
| Buyer category directory, 390 × 844 | [Phone categories](screenshots/buyer-categories-mobile.png) |
| Buyer search with an active keyboard suggestion, 390 × 844 | [Phone search](screenshots/buyer-search-mobile.png) |
| Buyer bulk SKU review with shortages and unavailable cases, 1,440 × 960 | [Desktop bulk review](screenshots/buyer-paste-review.png) |
| Buyer review showing reorder exceptions | [Reorder review](screenshots/buyer-reorder.png) |
| Seller queue and supplied quantities | [Desktop orders](screenshots/seller-desktop.png) |
| Seller catalogue and category assignment | [Desktop category editor](screenshots/seller-categories.png) |
| Admin overview | [Desktop](screenshots/admin-desktop.png) · [Tablet](screenshots/admin-tablet.png) · [Phone](screenshots/admin-phone.png) |
| GST and accounting | [Desktop](screenshots/admin-tax-desktop.png) · [Phone](screenshots/admin-tax-phone.png) |
| Pickup queue and checked quantities | [Phone queue](screenshots/seller-order-queue-phone.png) · [Phone picking](screenshots/seller-picking-phone.png) · [Tablet picking](screenshots/seller-picking-tablet.png) · [Desktop picking](screenshots/seller-picking-desktop.png) |
| Customer contact | [Phone order actions](screenshots/seller-contact-actions-phone.png) · [Tablet order actions](screenshots/seller-contact-actions-tablet.png) · [Phone contact draft](screenshots/seller-contact-phone.png) |
| Product creation | [Phone catalogue](screenshots/seller-catalogue-phone.png) · [Phone product form](screenshots/seller-add-product-phone.png) |
| Inventory and stock history | [Desktop inventory](screenshots/seller-inventory-desktop.png) · [Tablet inventory](screenshots/seller-inventory-tablet.png) · [Phone stock detail](screenshots/seller-inventory-phone.png) · [Phone stock adjustment](screenshots/seller-inventory-adjust-phone.png) |
| Pickup and shortages | [Phone shortage queue](screenshots/seller-shortage-queue-phone.png) · [Phone shortage order](screenshots/seller-shortage-order-phone.png) · [Buyer pickup progress on phone](screenshots/buyer-pickup-progress-phone.png) |
| Seller invoice and payment ledger | [Desktop invoice](screenshots/seller-invoice.png) |
| Seller pick confirmation, 390 × 844 | [Phone order](screenshots/seller-mobile.png) |

Rendered review exposed mobile hero overlap, keyboard focus escaping mobile overlays, cramped case controls and seller invoice alignment. The shipped layout wraps the hero headline off the photograph, moves and restores focus in mobile overlays, and gives buyers a direct-entry case field. The order and invoice screenshots were refreshed after the layout changes.
