import { useState } from 'react';
import {
  ArrowDownToLine, ArrowRight, ArrowUpRight, CalendarDays, ClipboardList, Clock3,
  FileCheck2, Landmark, Package, RefreshCw, TriangleAlert, Wallet
} from 'lucide-react';
import './admin.css';

const money = cents => new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' }).format(cents / 100);
const count = value => value.toLocaleString('en-AU');
const displayDay = (value, options = { day: 'numeric', month: 'short' }) => new Intl.DateTimeFormat('en-AU', {
  timeZone: 'Australia/Sydney', ...options
}).format(new Date(value.length === 10 ? value + 'T12:00:00.000Z' : value));
const plural = (number, word) => `${count(number)} ${word}${number === 1 ? '' : 's'}`;
const sellerUrl = (view, params) => `#/seller/${view}${params ? '?' + new URLSearchParams(params) : ''}`;

const ato = {
  invoice: 'https://www.ato.gov.au/businesses-and-organisations/gst-excise-and-indirect-taxes/gst/tax-invoices',
  food: 'https://www.ato.gov.au/calculators-and-tools/gst-food-and-beverage-search-tool',
  bas: 'https://www.ato.gov.au/businesses-and-organisations/preparing-lodging-and-paying/business-activity-statements-bas/how-to-lodge-your-bas',
  portal: 'https://onlineservices.ato.gov.au/',
  peppol: 'https://softwaredevelopers.ato.gov.au/eInvoicing',
  abr: 'https://abr.business.gov.au/'
};

function ActionLink({ href, children }) {
  return <a className="admin-action" href={href}>{children}<ArrowRight size={16} aria-hidden="true" /></a>;
}

function OfficialLink({ href, children }) {
  return <a className="admin-action" href={href} target="_blank" rel="noopener noreferrer">
    {children}<ArrowUpRight size={15} aria-hidden="true" />
  </a>;
}

function DataState({ resource, retry, name }) {
  if (resource.error) return <div className="admin-state" role="alert"><TriangleAlert size={21} /><strong>{name} unavailable</strong>
    <p>{resource.error}</p><button className="seller-button" type="button" onClick={retry}>Try again</button></div>;
  return <div className="admin-state" role="status">Loading {name.toLowerCase()}…</div>;
}

function Metric({ label, value, detail, href, icon: Icon }) {
  return <a className="admin-metric" href={href}>
    <span className="admin-metric-label"><Icon size={16} aria-hidden="true" />{label}<ArrowUpRight size={14} className="admin-metric-arrow" aria-hidden="true" /></span>
    <strong>{value}</strong><span className="admin-metric-detail">{detail}</span>
  </a>;
}

function Activity({ days }) {
  const [period, setPeriod] = useState(30);
  const [active, setActive] = useState(null);
  const selectedDays = days.slice(-period);
  const totals = selectedDays.reduce((total, day) => ({
    billed: total.billed + day.billed, received: total.received + day.received
  }), { billed: 0, received: 0 });
  const groupSize = period === 7 ? 1 : 5;
  const groups = [];
  for (let i = 0; i < selectedDays.length; i += groupSize) {
    const entries = selectedDays.slice(i, i + groupSize);
    groups.push({
      label: displayDay(entries[0].date),
      description: groupSize === 1 ? displayDay(entries[0].date) : `${displayDay(entries[0].date)} – ${displayDay(entries.at(-1).date)}`,
      billed: entries.reduce((total, day) => total + day.billed, 0),
      received: entries.reduce((total, day) => total + day.received, 0)
    });
  }
  const maximum = Math.max(1, ...groups.flatMap(point => [point.billed, point.received]));
  return <section className="admin-section admin-activity" aria-labelledby="activity-title">
    <div className="admin-section-head">
      <div><h2 id="activity-title">Billing activity</h2><p>Invoice totals and recorded payments · incl. GST</p></div>
      <div className="admin-period" role="group" aria-label="Billing activity period">
        {[7, 30].map(value => <button type="button" key={value} aria-pressed={period === value}
          onClick={() => { setPeriod(value); setActive(null); }}>{value} days</button>)}
      </div>
    </div>
    <div className="admin-chart-totals">
      <span><i /> Invoiced <strong>{money(totals.billed)}</strong></span>
      <span><i /> Received <strong>{money(totals.received)}</strong></span>
    </div>
    {totals.billed || totals.received ? <>
      <div className="admin-chart" role="group" aria-label="Billing and payment amounts by date">
        {groups.map((group, i) => <button type="button" key={group.label} aria-pressed={active === i}
          aria-label={`${group.description}, invoiced ${money(group.billed)}, received ${money(group.received)}`}
          onClick={() => setActive(i)}>
          <span className="admin-bar-area" aria-hidden="true">
            <i style={{ '--bar': `${100 * group.billed / maximum}%` }} />
            <i style={{ '--bar': `${100 * group.received / maximum}%` }} />
          </span><span className="admin-chart-label">{group.label}</span>
        </button>)}
      </div>
      <p className="admin-chart-summary" aria-live="polite">{active === null ? 'Select a column to see the amounts for that period.' :
        `${groups[active].description} · ${money(groups[active].billed)} invoiced · ${money(groups[active].received)} received`}</p>
    </> : <p className="admin-empty">No invoices or payments in this period.</p>}
  </section>;
}

export function OperationsDashboard({ resource, retry }) {
  const data = resource.data;
  return <div className="admin-page">
    <header className="admin-header">
      <div>
        {data && <p className="admin-date"><CalendarDays size={15} />{displayDay(data.today, { weekday: 'long', day: 'numeric', month: 'long' })}</p>}
        <h1>Operations overview</h1>
        <p>Manage pickup orders, stock and accounts receivable.</p>
      </div>
      <div className="admin-header-actions">
        <button type="button" className="seller-button" onClick={retry} disabled={resource.loading || resource.refreshing}>
          <RefreshCw size={15} aria-hidden="true" />{resource.refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
        <a className="seller-button seller-button-primary" href={sellerUrl('orders', { status: 'submitted' })}>Open picking queue <ArrowRight size={16} aria-hidden="true" /></a>
      </div>
    </header>
    {resource.loading || resource.error ? <DataState resource={resource} retry={retry} name="Overview" /> : <>
      <section className="admin-metrics" aria-label="Operational indicators">
        <Metric label="Orders to pick" value={count(data.pending.orders)} detail={`${plural(data.pending.cases, 'case')} requested`}
          href={sellerUrl('orders', { status: 'submitted' })} icon={ClipboardList} />
        <Metric label="Outstanding" value={money(data.receivables.balance)} detail={plural(data.receivables.openCount, 'open invoice')}
          href={sellerUrl('invoices', { status: 'open' })} icon={Wallet} />
        <Metric label="Overdue" value={money(data.receivables.overdue)} detail={plural(data.receivables.overdueCount, 'overdue invoice')}
          href={sellerUrl('invoices', { status: 'overdue' })} icon={Clock3} />
        <Metric label="Out of stock" value={count(data.catalogue.stockouts)} detail={`of ${count(data.catalogue.active)} active SKUs`}
          href={sellerUrl('inventory', { filter: 'out' })} icon={Package} />
      </section>
      <div className="admin-grid">
        <section className="admin-section admin-picks" aria-labelledby="pickup-title">
          <div className="admin-section-head"><div><h2 id="pickup-title">Pickup queue</h2><p>Oldest orders first</p></div>
            <ActionLink href={sellerUrl('orders', { status: 'submitted' })}>All pickups</ActionLink></div>
          {data.readyForPickup > 0 && <div className="admin-ready-link"><ActionLink href={sellerUrl('orders', { status: 'ready' })}>{plural(data.readyForPickup, 'order')} ready for pickup</ActionLink></div>}
          {data.pending.atRisk > 0 && <div className="admin-risk"><TriangleAlert size={16} aria-hidden="true" />
            <ActionLink href={sellerUrl('orders', { status: 'shortage' })}>{plural(data.pending.atRisk, 'order')} with a stock shortage</ActionLink></div>}
          {data.orders.length > 0 ? <ul className="admin-rows">
            {data.orders.map(order => <li key={order.id}><a href={sellerUrl('orders', { id: order.id })} className="admin-row">
              <span className="admin-row-icon"><Package size={18} aria-hidden="true" /></span>
              <span className="admin-row-name"><strong>{order.customerName}</strong><small>{order.number} · {displayDay(order.createdAt)}</small></span>
              <span className="admin-row-meta"><strong>{plural(order.cases, 'case')}</strong><small className={order.missingCases ? 'admin-warning-text' : ''}>
                {order.missingCases ? `${order.missingCases} short` : 'To pick'}</small></span>
              <ArrowRight size={15} className="admin-row-arrow" aria-hidden="true" />
            </a></li>)}
          </ul> : <p className="admin-empty">All caught up. New pickup orders will appear here.</p>}
        </section>
        <section className="admin-section admin-collections" aria-labelledby="collection-title">
          <div className="admin-section-head"><div><h2 id="collection-title">Overdue invoices</h2><p>Earliest due first</p></div>
            <ActionLink href={sellerUrl('invoices', { status: 'overdue' })}>View list</ActionLink></div>
          {data.receivables.invoices.length > 0 ? <ul className="admin-rows">
            {data.receivables.invoices.map(invoice => <li key={invoice.id}><a href={sellerUrl('invoices', { id: invoice.id })} className="admin-row">
              <span className="admin-row-name"><strong>{invoice.customerName}</strong><small>{invoice.number} · Due {displayDay(invoice.dueAt)}</small></span>
              <span className="admin-row-meta"><strong>{money(invoice.balance)}</strong></span>
              <ArrowRight size={15} className="admin-row-arrow" aria-hidden="true" />
            </a></li>)}
          </ul> : <p className="admin-empty">No overdue balances.</p>}
        </section>
        <Activity days={data.activity} />
        <section className="admin-section admin-tax-shortcut" aria-labelledby="tax-shortcut-title">
          <Landmark size={22} aria-hidden="true" />
          <h2 id="tax-shortcut-title">GST &amp; accounting</h2>
          <p>Review GST from supplied orders, download the ledger and see the BAS and eInvoicing handoffs.</p>
          <ActionLink href={sellerUrl('tax')}>Open finance workspace</ActionLink>
        </section>
      </div>
    </>}
  </div>;
}

function PeriodForm({ report, apply }) {
  return <div className="admin-period-form">
    <div className="admin-presets" role="group" aria-label="Reporting presets">
      {[
        ['This month', report.today.slice(0, 8) + '01', report.today],
        ['Last month', report.previousMonth.from, report.previousMonth.to],
        ['This quarter', report.quarterStart, report.today]
      ].map(([label, from, to]) => <button className="seller-button" type="button" key={label}
        aria-pressed={report.from === from && report.to === to} onClick={() => apply(from, to)}>{label}</button>)}
    </div>
    <form key={report.from + report.to} onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      apply(fields.get('from'), fields.get('to'));
    }}>
      <label>From <input type="date" name="from" defaultValue={report.from} required /></label>
      <label>To <input type="date" name="to" defaultValue={report.to} required /></label>
      <button className="seller-button" type="submit">Apply dates</button>
    </form>
  </div>;
}

export function TaxWorkspace({ resource, retry, apply, reset }) {
  const report = resource.data;
  const ledger = report && `/api/seller/accounting.csv?${new URLSearchParams({ from: report.from, to: report.to })}`;
  return <div className="admin-page">
    <header className="admin-header">
      <div><h1>GST &amp; accounting</h1><p>Reconcile invoice activity and prepare records for your accountant.</p></div>
      {report && <a className="seller-button seller-button-primary" href={ledger}><ArrowDownToLine size={16} aria-hidden="true" /> Download period CSV</a>}
    </header>
    <aside className="admin-specimen"><TriangleAlert size={18} aria-hidden="true" /><div>
      <strong>Demo business profile</strong>
      <p>{report ? `Issuer ${report.issuer.name} · ABN ${report.issuer.abn}. ` : ''}Verify the legal issuer, ABN and GST registration before live use.</p>
    </div></aside>
    {resource.loading || resource.error ? <>
      <DataState resource={resource} retry={retry} name="Tax report" />
      {resource.error && <button className="seller-button" type="button" onClick={reset}>Reset reporting period</button>}
    </> : <section aria-labelledby="gst-report-title" className="admin-section admin-tax-report">
      <div className="admin-section-head"><div><h2 id="gst-report-title">Invoice activity</h2><p>Australia/Sydney dates · {plural(report.invoiceCount, 'invoice')} · {plural(report.creditCount, 'adjustment')}</p></div></div>
      <PeriodForm report={report} apply={apply} />
      <dl className="admin-tax-summary">
        <div><dt>Taxable sales ex GST</dt><dd>{money(report.taxableSales)}</dd></div>
        <div><dt>GST-free sales</dt><dd>{money(report.gstFreeSales)}</dd></div>
        <div><dt>GST on invoices</dt><dd>{money(report.invoiceGst)}</dd></div>
        <div><dt>GST reduced by credits</dt><dd>{money(report.creditGst)}</dd></div>
        <div><dt>Payments recorded incl. GST</dt><dd>{money(report.payments)}</dd></div>
      </dl>
      <p className="admin-tax-note">Sales and GST use invoice issue dates. Credit notes and payments use their own transaction dates. Use your accounting system to reconcile and calculate BAS figures on your registered GST basis.</p>
      {report.invoices.length > 0 && <ul className="admin-rows admin-tax-invoices" aria-label="Recent invoices in period">
        {report.invoices.map(invoice => <li key={invoice.id}>
          <a className="admin-row" href={sellerUrl('invoices', { id: invoice.id })}>
            <span className="admin-row-icon"><FileCheck2 size={17} aria-hidden="true" /></span>
            <span className="admin-row-name"><strong>{invoice.number} · {invoice.customerName}</strong><small>Issued {displayDay(invoice.issuedAt)}</small></span>
            <span className="admin-row-meta"><strong>{money(invoice.total)}</strong><small>{money(invoice.gst)} GST</small></span>
            <ArrowRight size={15} aria-hidden="true" />
          </a>
        </li>)}
      </ul>}
    </section>}
    <section className="admin-section admin-handoffs" aria-labelledby="handoff-title">
      <div className="admin-section-head"><div><h2 id="handoff-title">Compliance &amp; connections</h2><p>Separate handoffs for product tax, BAS and customer invoices</p></div></div>
      <div className="admin-handoff-list">
        <article><h3>Tax invoices &amp; product GST</h3><span className="admin-status">Specimen PDFs</span>
          <p>Confirm supplied cases before invoicing. Review tax treatment at SKU level and check the registered issuer in ABN Lookup.</p>
          <OfficialLink href={ato.food}>ATO food GST lookup</OfficialLink>
          <OfficialLink href={ato.invoice}>ATO tax invoice rules</OfficialLink>
          <OfficialLink href={ato.abr}>ABN Lookup</OfficialLink>
        </article>
        <article><h3>BAS lodgment</h3><span className="admin-status">SBR not connected</span>
          <p>Reconcile the ledger in your accounting system. Lodge with ATO Online services, an authorised agent or SBR-enabled software.</p>
          <OfficialLink href={ato.portal}>ATO Online services for business</OfficialLink>
          <OfficialLink href={ato.bas}>ATO lodgment options</OfficialLink>
        </article>
        <article><h3>Peppol eInvoicing</h3><span className="admin-status">Provider not connected</span>
          <p>Customer eInvoices are exchanged between businesses through an accredited Peppol provider.</p>
          <OfficialLink href={ato.peppol}>ATO Peppol guidance</OfficialLink>
        </article>
      </div>
    </section>
  </div>;
}
