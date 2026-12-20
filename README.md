# Kinmel Bazaar Wholesale

A pickup-only ordering prototype for Australian Nepali and Indian grocery wholesale. Kinmel Bazaar Wholesale has a buyer workspace for trade ordering and a seller workspace for stock, picking, and accounts receivable. The React app uses a Node HTTP API and a local SQLite database seeded with 5,244 product variants.

## Run locally

Use Node.js 24 or later. From this folder:

```sh
npm ci
npm run dev
```

Open [the buyer catalogue](http://127.0.0.1:4173/) in your browser. The app needs the server running to load catalogue and order data. The API listens on port 4174. To run the compiled app and API together on port 4173, stop the dev process and run `npm run build` followed by `npm start`. The sample account and seller view are preconfigured. The role switch in the sidebar is available from the navigation menu on a phone.

The database defaults to `.data/mandi-demo.sqlite`. To start with a separate, freshly seeded state, use `DB_PATH=.data/another-demo.sqlite npm run dev`. Normal restarts preserve written records.

## Try the core workflows

1. In the buyer catalogue, search `poha`, `basmatii`, `Tilda 5 kg`, `Wai Wai 30x75g` or `TIL-BAS-5`. Add a line with **+**. Select the case count to type a quantity, then press Enter or leave the field. At four cases of the seed Tilda rice, the account’s volume price applies.
   Open **Categories** to browse by department, then use **All brands** or **In stock only** alongside search. Use the arrow keys and Enter to choose a suggestion. For a spreadsheet, use **Paste SKUs** and review the cases before adding ready products to the draft.
2. In **Quick reorder**, pick **ORD-0001**. The changes include a higher rice price, unavailable Maggi noodles and fewer cases of Masoor Dal. Load the adjusted draft, save it as a list, or review and submit it for pickup.
3. **Switch to seller** to open the admin **Overview**. Select a pickup, stock exception or overdue invoice directly. Open the newly submitted order and download its picking list. Reduce the supplied cases on a line, then choose **Confirm & invoice**. The generated invoice reflects the amounts picked. Buyer order history continues to show the originally requested quantities.
   In seller **Catalogue**, use **New category** and assign a product in its editor or with the optional `category` CSV column.
4. In seller **Invoices**, open an invoice to download the PDF, record part payment, issue a line credit, or queue a reminder. Open buyer **Invoices** to check the outstanding balance. Seller **Download accounting CSV** exports invoice and ledger movements.
5. In **GST & accounting**, review invoice GST, GST-free sales, credit adjustments and receipts by date. Download a period ledger and open the official ATO resources. The prototype uses specimen data and shows the connection states for SBR and Peppol.

An [example mixed-GST tax invoice](output/pdf/kinmel-sample-invoice.pdf) is available directly. The document uses fictitious issuer and buyer details.

## New pickup alerts

The buyer contact defaults to Yak Valley’s WhatsApp number, `+61411162827`. To change it, set `KINMEL_WHATSAPP_NUMBER` on the Node backend. In **Current order**, **Send order on WhatsApp** opens a draft with the selected products, case quantities, SKUs and pack sizes. The buyer reviews it and presses **Send** in WhatsApp. [WhatsApp click-to-chat guide](https://faq.whatsapp.com/5913398998672934/)

In [Seller → Orders](http://127.0.0.1:4173/#/seller/orders), open **Order alerts**, choose **Enable on this device** and allow notifications. Use **Send test alert** to check the device before relying on it. Each submitted order queues an alert for every enabled device. Tapping it opens that pickup directly. To stop alerts, turn them off from the same dialog.

Use the localhost preview on this Mac. To use alerts on a warehouse phone, serve the app over HTTPS with seller sign-in. On iPhone and iPad, add the site to the Home Screen, then open it from there before enabling alerts. Keep the SQLite database across restarts so the instance keeps its push keys and device subscriptions. Set `PUSH_SUBJECT` to a real operations contact such as a `mailto:` address for deployment. [Apple’s Web Push setup](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

For an optional backup copy to the warehouse inbox, configure these server environment variables together. The email includes the pickup number, case count and a direct link to the order.

| Variable | Value |
| --- | --- |
| `PUBLIC_APP_URL` | Warehouse app HTTPS URL |
| `ORDER_EMAIL_FROM` | Sender address on your verified Resend domain |
| `ORDER_EMAIL_TO` | Warehouse inbox address |
| `ORDER_EMAIL_API_KEY` | Resend sending key kept on the server |

The checkout saves queued alerts with the order. Push and email delivery run after checkout and retry temporary errors. Automated checks use simulated providers. [Resend email API](https://resend.com/docs/api-reference/emails/send-email)

## Evidence and handover

- [Detailed competitor, industry, ATO and design research](docs/RESEARCH.md)
- [Admin research, operational priorities and Australian tax handoffs](docs/ADMIN-RESEARCH.md)
- [Tablet and mobile seller workflow research](docs/SELLER-WORKFLOW.md)
- [Inventory and pickup workflow decisions](docs/WAREHOUSE-WORKFLOW.md)
- [Feature inventory, prioritisation, user journeys, metrics and production roadmap](docs/PRODUCT.md)
- [Validation results and screenshots](docs/VALIDATION.md)

```sh
npm test
npm run test:browser
node server/benchmark.mjs
```

Browser tests use Chrome on the development Mac when installed. On another environment, run `npx playwright install chromium` or choose an installed channel using `CHROME_CHANNEL`. The suite starts a separate in-memory SQLite instance, leaving the demo database intact.

## Prototype boundary

The workflows persist locally. The role switch stands in for authenticated buyer and warehouse sessions. Accounting uses a CSV export and reminders persist to a local outbox. A production pilot requires company-scoped identity, genuine supplier and customer details, approved SKU-level tax classifications, live accounting and mail integrations, real catalogue photography, operational audit records and tested backups. The production roadmap defines the pilot gates.

The [Kinmel Bazaar logo](public/kinmel-logo.jpg), [pantry photograph](public/images/kinmel-pantry.jpg) and seven department photographs come from the Kinmel storefront. The [product sheet](public/images/products.jpg) and the [Flour & Atta](public/images/categories/flour.jpg) and [Tea & Drinks](public/images/categories/tea.jpg) images were generated for the demonstration.
