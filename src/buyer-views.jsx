import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight, Bookmark, CalendarDays, Check, ChevronRight, ClipboardList,
  Clock3, History, MapPin, MessageCircle, PackageCheck, ReceiptText, RefreshCw, ShoppingBag, Trash2, X
} from 'lucide-react';
import { api, buyerURL, displayDate, money } from './buyer-api.js';
import { Alert, BuyerInvoiceLink, Dialog, EmptyState, ProductPhoto, Quantity, Status } from './buyer-components.jsx';
import { whatsappDraft } from './whatsapp.js';

const pictureKeys = ['tilda', 'everest', 'wai-wai', 'trs', 'aashirvaad', 'maggi', 'pickle', 'mustard-oil', 'masoor'];

export function Cart({ lines, quote, currentQuote, estimateStatus, quantities, known, setQuantity, count, status, onClose, open, onReview, onSaveList, cartRef, error, busy, whatsapp }) {
  const byId = Object.fromEntries((quote?.lines || []).map(line => [line.productId, line]));
  return <div ref={cartRef} className={`cart-panel ${open ? 'open' : ''}`} aria-label="Current order"
    role={open ? 'dialog' : 'complementary'} aria-modal={open || undefined}>
    <div className="cart-top">
      <div className="cart-title-row"><div className="cart-heading-icon"><ShoppingBag size={20} strokeWidth={1.8} /></div><h2>Current order</h2><span className="cart-count">{count}</span>
        <button className="icon-button cart-close" type="button" onClick={onClose} aria-label="Close current order" data-initial-focus><X size={20} /></button>
      </div>
      <p className="draft-state" data-state={status === 'Draft saved automatically' ? 'saved' : 'pending'}><span />{status}</p>
      {open && error && <Alert>{error}</Alert>}
    </div>
    <div className="cart-items">
      {lines.length === 0 ? <EmptyState title="Your order is empty" text="Add cases from the catalogue to begin." /> :
        lines.map(({ productId, qty }) => {
          const line = byId[productId];
          const product = known[productId];
          const name = line?.name || product?.name || productId;
          const available = line?.available ?? product?.stock;
          const exactPhoto = pictureKeys[Number(productId.slice(1)) - 1];
          const amount = line?.qty === qty ? line.lineTotal : undefined;
          return <div className="cart-line" key={productId}>
            <ProductPhoto image={product?.image || line?.image || exactPhoto} />
            <div className="cart-line-details">
              <div className="cart-line-title"><span>{name}</span>{amount !== undefined && <strong>{money(amount)}</strong>}</div>
              <div className="cart-line-pack">{line?.pack || product?.pack || 'Case'}</div>
              <div className="cart-line-controls">
                <Quantity name={name} sku={line?.sku || product?.sku} value={quantities[productId] || 0} max={available} onChange={newValue => setQuantity(productId, newValue)} removable />
                <button className="cart-remove" type="button" aria-label={`Remove ${name} from order`} onClick={() => setQuantity(productId, 0)}><Trash2 size={15} /></button>
              </div>
              {available !== undefined && available < qty && <div className="text-danger availability-note">{available ? `Only ${available} available` : 'No cases available'}</div>}
            </div>
          </div>;
        })}
    </div>
    <div className="cart-finish">
      <dl className="cart-totals">
        <div><dt>Subtotal ex GST</dt><dd>{estimateStatus ? '—' : money(currentQuote?.subtotal)}</dd></div>
        <div><dt>GST</dt><dd>{estimateStatus ? '—' : money(currentQuote?.gst)}</dd></div>
        <div className="cart-total"><dt>Estimated total</dt><dd>{estimateStatus ? '—' : money(currentQuote?.total)}</dd></div>
      </dl>
      {estimateStatus && <p className="cart-estimate-status" role="status">{estimateStatus}</p>}
      <button type="button" className="button primary cart-review" onClick={onReview} disabled={!lines.length || busy}>Review order <ChevronRight size={18} /></button>
      {whatsapp && !busy ?
        <a className="button secondary cart-whatsapp" href={whatsapp} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} /> Send order on WhatsApp</a> :
        <button type="button" className="button secondary cart-whatsapp" disabled><MessageCircle size={16} /> Send order on WhatsApp</button>}
      <button type="button" className="button plain cart-save" onClick={onSaveList} disabled={!lines.length || busy}><Bookmark size={16} /> Save as list</button>
      <div className="pickup-note"><MapPin size={17} strokeWidth={1.8} /><div><strong>Warehouse pickup</strong><span>Check order history for updates.</span></div></div>
    </div>
  </div>;
}

function PickupTimeline({ order, refreshing, refresh, error }) {
  if (order.status === 'invoiced' && !order.fulfilledAt && !order.collectedAt) {
    return <p className="pickup-history-legacy">Historical invoice · pickup status unavailable.</p>;
  }
  const closed = order.status === 'closed';
  const steps = [['Order placed', order.createdAt]];
  if (closed) steps.push(['Closed unfilled', order.fulfilledAt]);
  else {
    if (order.fulfilledAt || !order.collectedAt) steps.push(['Ready for pickup', order.fulfilledAt]);
    steps.push(['Collected', order.collectedAt]);
  }
  const place = closed || order.collectedAt ? steps.length - 1 : order.fulfilledAt ? 1 : 0;
  return <section className="pickup-history" aria-label={`Pickup status for ${order.number}`}>
    <div className="pickup-history-head">
      <strong><PackageCheck size={17} /> Pickup progress</strong>
      <button type="button" className="button plain small" onClick={refresh} disabled={refreshing}><RefreshCw size={14} /> {refreshing ? 'Refreshing…' : 'Refresh status'}</button>
    </div>
    <ol>
      {steps.map(([label, time], index) => <li key={label} data-complete={place >= index} aria-current={place === index ? 'step' : undefined}>
        <span className="pickup-step-dot" aria-hidden="true">{index < place && <Check size={12} />}</span>
        <span><strong>{label}</strong>{time && <time dateTime={time}>{displayDate(time)}</time>}</span>
      </li>)}
    </ol>
    {error && <p className="pickup-history-error" role="alert">{error}</p>}
  </section>;
}

export function OrderHistory({ orders, beginReorder, reorderOnly, focusOrder, onTrackedOrder }) {
  const [expanded, setExpanded] = useState(focusOrder ?? null);
  const [checkedOrder, setCheckedOrder] = useState(null);
  const [checkVersion, setCheckVersion] = useState(0);
  const list = orders || [];
  const selected = list.some(order => order.id === expanded) ? expanded : null;
  useEffect(() => {
    if (!selected || reorderOnly) return;
    let controller;
    function refresh() {
      controller?.abort();
      const check = new AbortController();
      controller = check;
      setCheckedOrder({ id: selected, refreshing: true, error: '' });
      api(`/orders/${selected}`, { signal: check.signal }).then(({ order }) => {
        if (check.signal.aborted) return;
        onTrackedOrder(order);
        setCheckedOrder({ id: selected, refreshing: false, error: '' });
      }).catch(error => {
        if (!check.signal.aborted) setCheckedOrder(previous => ({ ...previous, refreshing: false, error: error.message }));
      });
    }
    refresh();
    window.addEventListener('focus', refresh);
    return () => { controller?.abort(); window.removeEventListener('focus', refresh); };
  }, [selected, reorderOnly, checkVersion, onTrackedOrder]);

  return <div className="buyer-page">
    <div className="page-heading"><h1>{reorderOnly ? 'Quick reorder' : 'Order history'}</h1><p>{reorderOnly ? 'Start with a past order and review any changes before adding it to your draft.' : 'View your pickup orders, supplied quantities and invoices.'}</p></div>
    {!list.length ? <EmptyState icon={History} title="No orders yet" text="Your orders will appear here once submitted." /> :
      <div className="records">
        {list.map(order => {
          const status = checkedOrder?.id === order.id ? checkedOrder : null;
          return <article className="record" key={order.id}>
          <div className="record-row">
            <div className="record-icon"><ClipboardList size={21} strokeWidth={1.7} /></div>
            <div className="record-identity"><h2>{order.number}</h2><p>{displayDate(order.createdAt)} · {order.lineCount} {order.lineCount === 1 ? 'product' : 'products'} · {order.unitCount} {order.unitCount === 1 ? 'case' : 'cases'}</p></div>
            <div className="record-price"><strong>{money(order.total)}</strong><Status value={order.collectedAt ? 'collected' : order.status === 'invoiced' && order.fulfilledAt ? 'ready' : order.status} /></div>
            <div className="record-actions">
              <button className="button secondary small" type="button" onClick={() => setExpanded(expanded === order.id ? null : order.id)} aria-expanded={expanded === order.id}>
                {expanded === order.id ? 'Hide details' : reorderOnly ? 'View items' : 'Track pickup'}
              </button>
              <button className="button primary small" type="button" onClick={() => beginReorder(order)}><History size={15} /> Reorder</button>
            </div>
          </div>
          {expanded === order.id && <div className="record-expanded">
            {!reorderOnly && <PickupTimeline order={order} refreshing={status?.refreshing} error={status?.error} refresh={() => setCheckVersion(value => value + 1)} />}
            <div className="detail-line detail-label"><span>Product</span><span>Ordered</span><span>Supplied</span></div>
            {order.lines?.map(line => <div key={line.productId} className="detail-line"><span>{line.name}<small>{line.pack}</small></span><span>{line.qty}</span><span>{line.suppliedQty ?? '—'}</span></div>)}
            {order.invoiceId && <BuyerInvoiceLink href={buyerURL(`/invoices/${order.invoiceId}/pdf`)} />}
          </div>}
        </article>; })}
      </div>}
  </div>;
}

export function Lists({ lists, beginList, onDelete, onSave, navigate }) {
  return <div className="buyer-page">
    <div className="page-heading with-page-action"><div><h1>Saved lists</h1><p>Keep the cases you order regularly ready to add to your next pickup.</p></div><button type="button" className="button secondary" onClick={onSave}><Bookmark size={16} /> Save current order</button></div>
    {!lists?.length ? <EmptyState icon={Bookmark} title="No saved lists yet" text="Add products to your current order, then save the selection as a list." action="Browse catalogue" onClick={() => navigate('catalogue')} /> :
      <div className="records">
        {lists.map(list => <article className="record" key={list.id}>
          <div className="record-row"><div className="record-icon"><Bookmark size={21} strokeWidth={1.7} /></div>
            <div className="record-identity"><h2>{list.name}</h2><p>{list.lines.length} products · {list.lines.reduce((sum, line) => sum + line.qty, 0)} cases</p></div>
            <div className="record-actions">
              <button className="button plain small" type="button" aria-label={`Delete ${list.name}`} onClick={() => onDelete(list)}><Trash2 size={16} /></button>
              <button className="button primary small" type="button" onClick={() => beginList(list)}>Use list</button>
            </div>
          </div>
        </article>)}
      </div>}
  </div>;
}

export function Invoices({ invoices: initialInvoices }) {
  const [invoices, setInvoices] = useState(initialInvoices ?? []);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let controller;
    function refresh() {
      controller?.abort();
      const check = new AbortController();
      controller = check;
      setError('');
      api('/invoices', { signal: check.signal }).then(response => {
        if (!check.signal.aborted) setInvoices(response.invoices);
      }).catch(requestError => {
        if (!check.signal.aborted) setError(requestError.message);
      });
    }
    refresh();
    window.addEventListener('focus', refresh);
    return () => { controller?.abort(); window.removeEventListener('focus', refresh); };
  }, [version]);
  const balance = invoices.reduce((sum, invoice) => sum + (invoice.outstanding ?? invoice.balance ?? 0), 0);
  return <div className="buyer-page">
    <div className="page-heading"><h1>Invoices</h1><p>Download tax invoices for supplied orders and check what is outstanding.</p></div>
    {error && <div className="notice-bar"><Alert>{error}</Alert><button type="button" className="button secondary small" onClick={() => setVersion(value => value + 1)}>Refresh invoices</button></div>}
    {!!invoices.length && <div className="invoice-balance"><div><span>Outstanding balance</span><strong>{money(balance)}</strong></div><ReceiptText size={34} strokeWidth={1.2} /></div>}
    {!invoices.length ? <EmptyState icon={ReceiptText} title="No invoices yet" text="Your invoice is available once the warehouse confirms the supplied quantities." /> : <div className="records">
      {invoices.map(invoice => <article key={invoice.id} className="record record-row">
        <div className="record-icon"><ReceiptText size={22} strokeWidth={1.6} /></div>
        <div className="record-identity"><h2>{invoice.number}</h2><p><CalendarDays size={13} /> Due {displayDate(invoice.dueDate || invoice.dueAt)}</p></div>
        <div className="record-price"><strong>{money(invoice.total)}</strong>
          {invoice.balance > 0 && invoice.balance < invoice.total && <span className="invoice-due">{money(invoice.balance)} due</span>}
          <Status value={invoice.overdue ? 'overdue' : invoice.status} />
        </div>
        <div className="record-actions"><BuyerInvoiceLink href={buyerURL(`/invoices/${invoice.id}/pdf`)} /></div>
      </article>)}
    </div>}
  </div>;
}

export function Exceptions({ dialog, count, onClose, onApply }) {
  const { source, lines, exceptions } = dialog;
  const changesByProduct = new Map();
  for (const item of exceptions) {
    if (!changesByProduct.has(item.productId)) changesByProduct.set(item.productId, []);
    changesByProduct.get(item.productId).push(item);
  }
  return <Dialog heading={`Review ${source}`} onClose={onClose}>
    <p className="modal-copy">{exceptions.length ? 'Review these changes before loading the available items.' : 'Stock, quantities and prices are up to date.'}</p>
    {exceptions.length > 0 && <ul className="exceptions">
      {[...changesByProduct].map(([productId, changes]) => <li key={productId}>
        <strong>{changes[0].name || productId}</strong>
        <div className="exception-details">{changes.map(item => <div key={item.type}>
          <span className="exception-type">{item.type === 'price' ? 'Price changed' : item.type === 'quantity' ? 'Quantity adjusted' : 'Unavailable'}</span>
          <p>{item.type === 'price' ? `${money(item.previousPrice)} → ${money(item.unitPrice)} per case` :
            item.type === 'quantity' ? `${item.requested} requested · ${item.available} available` : 'Removed from this draft'}</p>
        </div>)}</div>
      </li>)}
    </ul>}
    <p className="modal-count">{lines.length} products · {lines.reduce((total, line) => total + line.qty, 0)} cases{count > 0 ? ' · replaces your current draft' : ''}</p>
    <div className="modal-actions"><button type="button" className="button secondary" onClick={onClose}>Cancel</button><button type="button" className="button primary" disabled={!lines.length} onClick={onApply}>{count ? 'Replace draft' : 'Load draft'}</button></div>
  </Dialog>;
}

export function Checkout({ quote, terms, onClose, onSubmit, busy, error, reference, setReference }) {
  return <Dialog heading="Review your order" onClose={onClose} className="checkout-modal" busy={busy}>
    <p className="modal-copy">Warehouse pickup · You’ll receive an invoice for the cases confirmed by the warehouse.</p>
    {error && <Alert>{error}</Alert>}
    <div className="checkout-lines">
      {(quote?.lines || []).map(line => <div key={line.productId}><span><strong>{line.name}</strong><small>{line.qty} cases · {line.pack}</small></span><strong>{money(line.lineTotal)}</strong></div>)}
    </div>
    <dl className="cart-totals checkout-totals">
      <div><dt>Subtotal ex GST</dt><dd>{money(quote?.subtotal)}</dd></div><div><dt>GST</dt><dd>{money(quote?.gst)}</dd></div><div className="cart-total"><dt>Estimated total</dt><dd>{money(quote?.total)}</dd></div>
    </dl>
    {terms !== undefined && <p className="modal-count">{terms ? `Payment due ${terms} days from invoice date.` : 'Payment due on invoice.'}</p>}
    <label className="field">Purchase order reference <span>(optional)</span><input value={reference} maxLength={80} onChange={event => setReference(event.target.value)} placeholder="e.g. PO-1042" /></label>
    <div className="modal-actions"><button className="button secondary" type="button" onClick={onClose} disabled={busy}>Back</button><button type="button" className="button primary" onClick={onSubmit} disabled={!quote || busy}>{busy ? 'Submitting…' : 'Submit pickup order'}<ArrowUpRight size={16} /></button></div>
  </Dialog>;
}

export function Success({ order, whatsappNumber, onClose, onHistory }) {
  const cases = `${order.unitCount} ${order.unitCount === 1 ? 'case' : 'cases'}`;
  const message = `Hi Yak Valley, I've placed pickup order ${order.number} for ${cases}.${order.reference ? ` PO reference: ${order.reference}.` : ''} Thank you!`;
  const whatsapp = whatsappDraft(whatsappNumber, message);
  return <Dialog heading="Order submitted" onClose={onClose}>
    <div className="success-mark"><Check size={28} /></div>
    <p className="modal-copy">Order <strong>{order.number}</strong> has reached the warehouse. Check order history for its status and tax invoice after supply is confirmed.</p>
    {whatsapp && <p className="modal-copy">You can also share your order reference with Yak Valley in WhatsApp.</p>}
    <div className="modal-actions">
      {whatsapp && <a className="button secondary" href={whatsapp} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} /> Share order on WhatsApp</a>}
      <button className="button primary" type="button" onClick={onHistory}><Clock3 size={16} /> View order history</button>
    </div>
  </Dialog>;
}
