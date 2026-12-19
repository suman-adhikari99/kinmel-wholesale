# Kinmel Bazaar Wholesale product strategy

**Decision date** 13 December 2026, Australia/Sydney

Kinmel Bazaar Wholesale is a pickup-only trade workspace for grocery stores and restaurants ordering from an Australian Nepali and Indian wholesaler. The buyer's routine is search, set case quantities, review and submit. The seller's routine is pick, confirm supply and issue the invoice from that same record. The differentiator is how little work either person does when an order repeats or arrives short.

## Product decisions

| Assumption to test | Decision | Why it matters |
| --- | --- | --- |
| The biggest friction is loading a large range. | Measure successful item finding and ordering time. Use curated Nepali and Indian retail aliases, spelling tolerance and explicit pack units, and keep exact SKU matches ahead of fuzzy suggestions. | Generic autocomplete can look quick while increasing purchase errors. Canonical pack identification and assisted discovery can reduce search failure and wrong case size. |
| Every buyer wants the full catalogue first. | Give repeat buyers their frequent items, saved lists and previous order, with direct catalogue access for exceptions. | A 30-line grocery replenishment often starts with a known basket. A new customer can still discover and compare packs. |
| Duplicate an order with no questions. | Reprice and validate every line with the current account, show only changed price, stock or quantity exceptions, then require one explicit handoff to the draft. | Silent partial orders create disputes. Repeated warnings on unchanged rows slow the normal path and make meaningful changes easier to miss. |
| Treat the submitted order and invoice as the same record. | Keep the order's agreed price and tax snapshot, preserve requested quantities, and create the invoice only from the seller's confirmed supplied quantities. | Quantity shortfalls are expected. Retyping the order or creating a document too early moves picking errors into receivables. |
| More operational tooling will improve a pickup-only business. | Supply a queue, pick list and short-pick confirmation. Validate collection timing and staff process with the merchant before adding booking or warehouse complexity. | The valuable issue is deciding what is available for collection and what the buyer owes. |
| Standing orders and promotions will drive retention. | Start with safe repeat ordering. Pilot opt-in reminders and recurring schedules once buyers demonstrate predictable cadence and enough stock and pricing stability. | A quicker routine is durable value. Automatic repeats can create unneeded stock, plus exceptions that someone must resolve. |
| Accounting automation starts by connecting a provider. | Establish one authoritative invoice snapshot and payment ledger first. Validate the CSV or demo sync, then connect Xero through a retryable integration and reconciliation reporting. | Errors in item codes, tax mappings or payment ownership propagate faster after connection. |

Research basis and source links are in [RESEARCH.md](RESEARCH.md).

## Prioritised feature inventory

Impact is expected contribution to revenue, seller time, accuracy or cash flow. Value is expected usefulness to buyers and seller staff. Both use a 1–5 scale. Effort is relative for a small production team, where **S** is an isolated workflow, **M** is a workflow spanning data and UI, and **L** involves integrations, migrations or broader operations. **P0** is pilot-critical, **P1** should follow core stability, and **P2** needs demand evidence. Hard financial and data integrity controls qualify as P0 even when buyers seldom see them. Scores are initial hypotheses, with acceptance criteria to verify them.

| Capability | Impact | Effort | Value | Priority | Acceptance signal |
| --- | ---: | :---: | ---: | :---: | --- |
| Approved trade accounts, location and role access | 5 | L | 5 | P0 | Accounts see only their catalogue, prices, drafts, orders and invoices. Buyer and seller identities are separated. |
| Catalogue with stable SKU, brand, size, case contents, images and category | 5 | M | 5 | P0 | Search and line entry use a stable sellable pack. One item can have several distinct packs. |
| Exact SKU and brand search, aliases, misspelling and pack-size matching | 5 | M | 5 | P0 | Exact SKU ranks first. Pilot queries such as chiura, chura and poha retrieve a relevant pack. A query for 5 kg favours the explicit size. |
| Category browse, contextual search and paged results | 5 | M | 5 | P0 | The buyer can browse departments, reach the correct SKU with the keyboard or touch, and refine scoped results by brand and available stock without affecting the draft. |
| Saved drafts and unsaved/retry feedback | 5 | M | 5 | P0 | Leave or refresh after an acknowledged update and recover the same item quantities. Concurrent edits are surfaced in production. |
| Case entry and clear unit-of-measure constraints | 5 | S | 5 | P0 | Editable numeric controls reject invalid values and label the price and units against the purchase quantity. |
| Personalised account price and volume discounts | 5 | M | 5 | P0 | The selected trade account and current quantity determine the displayed case price and total. |
| Stock availability and server quote validation | 5 | M | 5 | P0 | Buyer sees a shortage during review and can fix it before submitting. |
| Estimated subtotal, labelled GST and total | 5 | S | 5 | P0 | Cart totals update with valid quantities and state what the warehouse will confirm. |
| Pickup order review, optional PO and stable acknowledgement | 5 | M | 5 | P0 | Buyer can review line prices, PO and totals and receives one stable order number. |
| Order history and invoice access | 4 | M | 5 | P0 | Buyer finds requested and supplied quantities, the historic order and its PDF. |
| Quick reorder with price, unavailable and quantity exceptions | 5 | M | 5 | P0 | Review highlights exceptions only and exposes any draft replacement before applying changes. |
| Frequent products | 4 | S | 5 | P0 | Known repeat items are available immediately and support direct case entry. |
| Named saved lists | 4 | M | 5 | P0 | Buyers can reuse a set of pack and quantity selections against current price and stock rules. |
| Seller order queue and order detail | 5 | M | 5 | P0 | Warehouse can find pending orders and open their requested and available quantities. |
| Picking list and short-pick confirmation | 5 | M | 5 | P0 | Pick list contains SKU, pack, location and cases. Short-pick entry is carried through to invoice and buyer history. |
| Customer management and payment terms | 5 | M | 5 | P0 | Authorised staff can edit account details, commercial terms and negotiated prices without re-entering orders. |
| Product, category, availability and bulk catalogue changes | 5 | M | 5 | P0 | Seller can edit product pricing and availability, create categories and reassign SKUs individually or by CSV. |
| Automatic invoice, mixed GST, rounding and PDF | 5 | M | 5 | P0 | Invoice amounts derive from confirmed supplied quantities. Buyer can retrieve the document. |
| Partial payments, balance and credit notes | 5 | M | 5 | P0 | Every payment reduces the open balance exactly once. Adjustments are traceable to the original invoice. |
| Duplicate prevention, price history and stock consistency | 5 | M | 5 | P0 | Repeated submit or confirm yields one outcome. Retry and competing stock requests preserve inventory and documents. |
| Accounting handoff and reconciliation | 5 | L | 5 | P0 | A local export demonstrates the mapping. Production sync verifies tax codes, record identities, document states and recovery with the accounting tenant. |
| Payment reminders | 4 | M | 4 | P1 | Show due and overdue items in the pilot. Approve policy, avoid duplicate reminders and stop after settlement before live automation. |
| Ready for collection state and buyer notification | 4 | M | 5 | P1 | Confirm a pickup location and procedure. Send one notification at the operationally correct state, with an auditable retry. |
| Warehouse barcode scan, bins and multiple collection sites | 4 | L | 4 | P1 | Add after observing pick variance, count discrepancies and site-specific stock ownership. |
| Buyer paste and upload by SKU and case quantity | 5 | M | 5 | P0 | Buyer can review a 30-line replenishment list in one action, resolve exceptions and add approved quantities to the existing draft. |
| Staff-assisted order entry | 4 | M | 4 | P1 | Staff use the same price and validation rules as the buyer. |
| Search tuning tools, GTIN and local-language enrichment | 4 | M | 4 | P1 | Tag unmatched terms and curate synonym packs with shopper and seller review. Exact GTIN identifies the selling unit where available. |
| Payment provider, reminders through approved channels and credit controls | 4 | L | 4 | P1 | Test settlement, reversal, cancellation and daily reconciliation in sandbox. Confirm credit policy and merchant consent before collection. |
| Purchasing roles, permissions, financial audit and backup | 5 | L | 5 | P0 | Secure sign-in, event logs, restore and segregation checks pass before live account access. |
| Shared company lists, buyer approvals and contract schedules | 3 | M | 3 | P2 | Pilot customers can name the buyer role, workflow and approval threshold. |
| Scheduled repeat orders, commercial campaigns and related products | 3 | M | 3 | P2 | Use measured cohorts and opt-in. Compare retention and margin with a baseline. |
| Variable-weight SKU and substitution workflows | 3 | L | 3 | P2 | Define decimal quantity, weigh-and-confirm rules, stock conversion and substitution consent with warehouse staff first. |
| Peppol eInvoicing | 3 | L | 3 | P2 | Enable through an accredited route where customers need structured exchange and finance confirms the mapping. |

## Buyer journeys

| Journey | Main path | Recovery and next step |
| --- | --- | --- |
| First trade order | Open the trade workspace → search by name, alias, brand, SKU or size → check case pack, customer price and availability → enter cases → review GST and total → submit for pickup. | If the search is empty, retain the query and show a clear route to broaden it. If availability or price changes between draft and submit, retain the basket, refresh the quote and require a fresh review. |
| Routine replenishment | Quick reorder → select a previous order → skim only changed price, unavailable and quantity exceptions → load draft → adjust cases → submit. | Show a count of unchanged products and all valid lines available for review. Unavailable items stay visible in the exception summary. Require confirmation before replacing a different draft. With zero exceptions, the buyer can continue without inspecting unchanged lines. |
| Build from saved or frequent items | Start from frequently purchased cases or choose a named list. Validate against live trade pricing and stock and rework exceptions. | Save reusable selections separately from the active draft. Keep corrected quantities and let buyers resume the draft after successful autosave. |
| Build from a replenishment sheet | Catalogue → Paste SKUs → paste or upload SKU and case columns → review matches and exceptions → add ready rows to the draft. | Combine repeated SKUs. Keep the existing draft and check any changed stock or price before applying. The buyer can edit the pasted list or add only the ready products. |
| Review supply and finance | Open order history → compare ordered and supplied cases → open invoices → view invoice status, payment terms and outstanding balance → download PDF. | A pending order explains when its invoice becomes available. Credits and settlement events must be traceable to the order and invoice so disputes can be reconciled. |

## Seller journeys

| Journey | Main path | Recovery and next step |
| --- | --- | --- |
| Pick the queue | Open submitted order → inspect availability or export picking list → collect stock → enter actual supplied cases → confirm and invoice. | Distinguish unavailable SKU from a partial quantity. Prevent over-supply and overselling under concurrent activity. A retry retrieves the same invoice or a recoverable conflict. |
| Handle account and range changes | Find the customer or SKU → update trading data, availability or pricing → validate and apply a CSV batch where appropriate. | Report invalid rows clearly and prevent partial silent imports. New quotes use updated prices. Submitted sales and issued invoices retain their historical data. |
| Close and reconcile receivables | Open invoice → check term and balance → record a partial payment or issue a linked credit note → export or sync to accounting → retry only unresolved handoffs. | Separate payment deductions from adjustment events. Prevent payment greater than the outstanding amount unless an authorised overpayment workflow exists. Stop reminders when balance reaches zero. |

## Prototype coverage

The React and SQLite demo exercises catalogue search, account-aware and volume pricing, draft persistence, saved lists, exception-first reorder, pickup submission, seller picking and invoicing, and receivables. The buyer workspace opens on a seeded trade account, with a role switch for demonstrating the seller workspace. Customer administration is interactive. Sign-in, invitation and per-user permissions are production work.

The catalogue combines representative grocery items with generated variants to exercise behaviour at scale. The demonstration photography, customer details, account pricing and product tax classifications require replacement or verification with the merchant's live records. Pick lists use the existing order, and finance can record a demo payment or credit. The accounting handoff is a local export and a reminder is queued locally. Provider credentials, real collections, buyer notifications and reconciliation against an external ledger require a live integration.

## Operating rules

- **Search.** Prioritise exact SKU, then strong title and pack matches, curated aliases and spelling similarity. Index brand, name, category and pack data. Keep exact pack dimensions authoritative for fulfilment. Start with a staff-curated Romanised alias set and gather buyer terms to improve it. Aliases support discovery, while substitutions require agreement.
- **Commercial terms.** Resolve the price and volume break together and show the unit of sale. Apply discounts before GST. Snapshots preserve the price and tax class used in the accepted order. Write rules for negotiated-price versus quantity-break precedence and test their sums with the merchant.
- **Data ownership.** A product owns current identity and availability. An account owns trading rules. An order line owns requested quantity and the accepted price snapshot. Confirmed supply owns fulfilled quantity, and the invoice and payment ledger own currency amounts and adjustments. A status event should identify which operation succeeded and who authorised it in production.
- **Stock policy.** A draft is an estimate. At pilot go-live, confirm how on-hand, available and held stock interact across walk-ins, submitted orders and warehouse picks. Reserve against eligible submitted orders transactionally where needed, release unused units, and expose exceptions to staff. If counts are only periodic, label stock confidence and review discrepancies before invoicing.
- **Payment and tax.** Confirm the actual business identifiers, GST registration, food classifications, rounding method and terms with finance. The prototype calculates in integer AUD cents and rounds GST per taxable line. Confirm the production rounding method against the accounting platform, including invoices with several small taxable lines. Keep one authoritative invoice balance. Accounting sync uses a durable outbox, stable document identifiers, idempotency keys, retry and manual review for ambiguous matches. The local demo uses seeded data and simulated accounting and reminder flows.
- **Access and integration.** The prototype uses local persistence for interactive workflows. Production requires authenticated company membership, permission-scoped operations, backups and restore tests, controlled integrations and traceability for accounting changes.

## Measurement plan

Run a quick baseline on the current workflow and a moderated pilot with grocery stores and restaurants. Sample both experienced and new buyers, conduct desktop and mobile tasks, and exercise a deliberately changed 30-line reorder. Instrument durations at the workflow transitions, use anonymous query analytics and sample actual disputes. These thresholds are pilot goals, with no implied business forecast.

| Metric | Definition | Proposed pilot gate |
| --- | --- | --- |
| Repeat order time | Median from opening Quick reorder to submission for a typical stock-up order. | Within 60 seconds for a 30-line reorder without exceptions, and at least 40% below the pre-pilot median. |
| Exact pack search | Expected SKU or variant appears in the first five results on a labelled query set. | At least 90% of representative text, alias and packaging queries. Exact SKU checks pass every time. |
| Search response | p95 API latency for representative catalogue and search requests under stated load and cache conditions. | At most 150 ms warm server p95 during the pilot load profile. Check slower devices separately. |
| Buyer order adoption | Active eligible pilot accounts making self-service orders and the share of their orders made self-service. | Reach 60% self-service order share for enrolled accounts by week four, with assisted ordering still available. |
| Correction rate | Orders requiring manual product, ordered quantity, price or invoice corrections after submission. Keep normal stock short-picks as a separate reason. | At least 30% fewer corrections per 100 orders. |
| Seller handling time | Median active staff minutes per order from opening the order to issuing the invoice. | At least 30% below baseline with no increase in discrepancies between supplied and invoiced goods. |
| Finance integrity | Duplicate documents or unresolved variance among supply, GST, credits, payments and receivable. | Zero duplicate invoices and zero unexplained variances during parallel reconciliation. |
| Repeat and cash outcomes | 30-day repeat ordering, on-time payment share and debtor days across comparable buyer cohorts. | Establish baseline and compare directionally across the first two cohorts. Inspect disruptions and case mix before attributing changes to product features. |

## Production roadmap

| Stage | Work | Exit gate |
| --- | --- | --- |
| Prototype verification | Use the seeded dataset to exercise the phone, tablet and desktop layouts, search, historic prices, order submission, draft, seller picking, short supply, invoice math and duplicate handling. | Record environment, fixtures, browser evidence and observed timings beside pass/fail results. |
| Data and operational pilot | Import a clean SKU subset using real pack identifiers and tax classes. Add staff access and company membership. Set up a backup, match catalogue and customer codes, test correct short picks, and observe a pickup handover with staff. | Finance approves real document fields and test calculations. Buyers find representative items on phone. Access isolation and restore tests pass. |
| Accounting shadow run | Connect an accounting sandbox, confirm mapping and tax codes, implement retry and conflict review, and compare a full invoice/payment cycle to staff's existing accounts. Test partial payments and GST adjustments. | Stable identifiers reconcile every sampled invoice, payment and credit to completed supply. No unexplained variances or duplicates. |
| Live pilot | Transition a small group of repeat accounts with assisted-order fallback. Add approved collection timing, ready notices and payment reminder policy when staff can act on these states. | Pilot meets order time, handling time, search and finance gates. |
| Scale | Import the complete approved catalogue. Load test realistic concurrency and CSV batches. Tune search from genuine query logs. Measure accounts receivable and retention. Prioritise scanning, repeat scheduling and Peppol based on observed use. | Support can trace any order to availability, confirmed supply, invoice, payment and adjustment, with tested recovery for external failures. |
