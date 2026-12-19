# Kinmel seller workflow research

Reviewed on 15 December 2026, Australia/Sydney. The production Kinmel dashboard was read locally as a design and workflow reference. Prototype validation used isolated demo data.

## What the production dashboard taught us

| Surface | Production pattern | Wholesale decision |
| --- | --- | --- |
| Find an order | Status tabs and counts, ID or customer search, date filters and pagination. The list and the detail modal can each expose status changes. [Orders page](../../../kinmel-prod/dashboard/app/dashboard/orders/page.tsx) | One queue per pickup state and one place to change state. Search by order number, business, PO, product name or SKU. Keep the search intact when returning from a compact detail view. |
| Pick and verify | A persistent checklist, per-item state, printed picking list and a ready action in the order modal. [Order detail](../../../kinmel-prod/dashboard/components/orders/order-detail-modal.tsx) | Sort by picking location. Show ordered and supplied cases together, save each checked quantity, and provide an exceptions view. Confirm supply through the existing financial transaction before marking pickup readiness. |
| Contact | A separate contact modal offers calls, email, SMS, WhatsApp and editable templates. Launching a channel records an attempt in the production code. [Customer contact](../../../kinmel-prod/dashboard/components/orders/contact-customer-modal.tsx) | Put direct call and email actions on the order. Keep topic presets and account contact edits in Contact options. Launching an app provides no evidence of contact or delivery, so the prototype keeps these as staff-initiated actions. |
| Create products | The catalogue opens a product modal, with images, variant editing, SKU validation, pricing, stock and location. [Products page](../../../kinmel-prod/dashboard/app/dashboard/products/page.tsx) · [Product form](../../../kinmel-prod/dashboard/components/products/product-modal.tsx) | Require a photo with a preview, plus the sellable case SKU, brand, department, unit size, units per case, case price, GST and opening cases. Location and aliases are optional. Default to hidden. Separate catalogue creation from adding a case to a buyer's order. |

Production source behaviours were inspected in code. Timing and usability measurements from the live production service are unavailable.

## Evidence and interaction choices

- **Pickups before reporting.** Wholesale operators need order handling, picking and packing in one workflow. The dashboard links to pending and ready orders. A confirmed order retains its invoice and moves from ready to collected when staff record the physical handover. Older invoices with no handover history retain their historical invoice status. [Fresho operations](https://www.fresho.com/au/operations) · [Ordermentum supplier tools](https://www.ordermentum.com/supplier/features)
- **Search from the record a staff member has.** PO, business, product and SKU search help staff responding to a call or tracing a missing case. Put customer contact, current state and quantities in the same detail view. [Shopify order filtering](https://help.shopify.com/en/manual/fulfillment/managing-orders/viewing-orders) · [Shopify order detail and timeline](https://help.shopify.com/en/manual/fulfillment/managing-orders/managing-order-details)
- **Make charges explicit.** Before adding a requested SKU, show exact pack, available cases and case price. Revalidate account pricing and remaining unreserved stock atomically. Keep existing lines' prices fixed. Reject duplicates and stop additions after confirmation. Publish new catalogue products only when the seller selects buyer visibility. [Shopify editing order items](https://help.shopify.com/en/manual/fulfillment/managing-orders/editing-orders/products) · [Shopify product visibility](https://help.shopify.com/en/manual/products/product-status)
- **Use the available screen width.** At phone and narrower tablet widths, open a full-width work screen with a Back to orders action. At wide widths, keep the queue alongside the detail. Use larger touch targets, a bottom confirmation action and compact catalogue rows with visible price and stock. Reserve stronger colour for actionable or changed states and give each such state a text label. [Apple split views](https://developer.apple.com/design/human-interface-guidelines/split-views) · [Apple buttons and touch targets](https://developer.apple.com/design/human-interface-guidelines/buttons)

## Acceptance priorities

| Priority | Task | Pilot measure |
| --- | --- | --- |
| P0 | Find the exact order from a PO, product or SKU | Correct order opened on the first attempt. Measure time and wrong-order opens against the current seller workflow. |
| P0 | Resume picking across a refresh | A checked quantity is available after reloading. If available stock changes, show the exception and validate the final supply. |
| P0 | Contact a customer about a shortage | Open the correct contact and a draft containing the order reference without re-keying it. Record actual communication through the team's approved channel. |
| P0 | Track ready orders and pickup handovers | Confirm and invoice once, then record collection once. Compare ready counts to actual pickups. |
| P0 | Add a sellable case and protect pricing | Validate duplicate SKU, pack, GST and visibility. Add extra cases to an open order only after price and stock checks. |
| P1 | Audit under multiple staff accounts | Verify staff roles, concurrent picking accountability, recorded communication and approvals before enabling live customer data. |

Product photos selected as JPEG, PNG or WebP are previewed and converted to a compact JPEG. The photo and product are saved together. Older catalogue entries retain their existing imagery. Contact actions open the staff member's device apps for a call or an email draft.
