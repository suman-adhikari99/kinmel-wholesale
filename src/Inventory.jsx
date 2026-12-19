import { useEffect, useRef, useState } from 'react'
import {
  ArrowDownRight, ArrowLeft, ArrowRight, ArrowUpRight, Box, ChevronLeft, ChevronRight,
  ClipboardList, Layers3, PackageCheck, RefreshCw, Search, SlidersHorizontal, TriangleAlert
} from 'lucide-react'
import { Dialog, ProductPhoto } from './buyer-components.jsx'
import { request, usePost, useQuery, useResource } from './seller-api.js'
import './inventory.css'

const count = value => value.toLocaleString('en-AU')
const date = new Intl.DateTimeFormat('en-AU', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Australia/Sydney' })
const statuses = [
  { id: 'all', name: 'All products', total: 'active', unit: 'active SKUs', icon: Layers3 },
  { id: 'short', name: 'Order shortages', total: 'short', unit: 'SKUs short', icon: TriangleAlert },
  { id: 'low', name: 'Low stock', total: 'low', unit: 'SKUs at reorder point', icon: Box },
  { id: 'out', name: 'Out of stock', total: 'out', unit: 'SKUs with zero available', icon: ClipboardList }
]
const adjustmentTypes = [
  ['receive', 'Receive cases'],
  ['count', 'Record a stocktake'],
  ['remove', 'Remove cases']
]
const movementLabels = { receive: 'Stock received', count: 'Stocktake', remove: 'Stock removed', picked: 'Cases picked', opening: 'Opening stock', catalogue: 'Catalogue adjustment' }
const orderLink = id => `#/seller/orders?id=${encodeURIComponent(id)}`

function StateMessage({ error, retry, children }) {
  return <div className="inventory-state" role={error ? 'alert' : 'status'}>
    <span>{children}</span>
    {retry && <button type="button" className="seller-button" onClick={retry}>Try again</button>}
  </div>
}

function Adjustment({ data, refresh, close, onSaved }) {
  const [mode, setMode] = useState('receive')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const post = usePost()
  const { stock, reserved } = data.position
  const quantity = Number(amount)
  const next = mode === 'count' ? quantity : stock + (mode === 'receive' ? quantity : -quantity)
  const valid = /^\d+$/.test(amount) && Number.isSafeInteger(quantity) && quantity >= (mode === 'count' ? 0 : 1)
    && next >= 0 && next <= 100000
  const shortage = valid ? Math.max(0, reserved - next) : 0

  async function save(event) {
    event.preventDefault()
    if (!valid || busy) return
    setError('')
    setBusy(true)
    try {
      const updated = await post(`/inventory/${data.product.id}/adjust`, {
        mode, quantity, note: note.trim(), ...(mode === 'count' ? { expectedOnHand: stock } : {})
      })
      onSaved(updated)
    } catch (err) {
      setError(err.message)
      if (err.status === 409) refresh()
    } finally {
      setBusy(false)
    }
  }

  return <Dialog heading="Adjust stock" onClose={close} busy={busy} className="seller-action-modal inventory-adjust">
    <p className="modal-copy">{data.product.name} · {data.product.sku}</p>
    {error && <p className="seller-action-error" role="alert">{error}</p>}
    <form onSubmit={save}>
      <fieldset disabled={busy}>
        <label className="seller-modal-field">Adjustment type<select value={mode} onChange={event => { setMode(event.target.value); setAmount(''); setError('') }}>
          {adjustmentTypes.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select></label>
        <label className="seller-modal-field">{mode === 'count' ? 'Cases counted' : 'Number of cases'}<input autoFocus type="number" min={mode === 'count' ? 0 : 1}
          max={100000} step="1" required inputMode="numeric" value={amount} onChange={event => setAmount(event.target.value)} /></label>
        <label className="seller-modal-field">{mode === 'remove' ? 'Reason' : 'Reference or note (optional)'}<input type="text" maxLength={180}
          required={mode === 'remove'} value={note} onChange={event => setNote(event.target.value)} /></label>
      </fieldset>
      {valid && <div className="inventory-adjust-preview">
        <span>On hand <strong>{count(stock)} → {count(next)} cases</strong></span>
        <span>{data.product.active ? 'Available for sale' : 'Unreserved stock'} <strong>{count(Math.max(0, next - reserved))} cases</strong></span>
        {shortage > 0 && <p className="inventory-warning"><TriangleAlert size={16} /> Open orders will be short by {count(shortage)} {shortage === 1 ? 'case' : 'cases'}.</p>}
      </div>}
      <div className="modal-actions">
        <button className="button secondary" type="button" onClick={close} disabled={busy}>Cancel</button>
        <button className="button primary" type="submit" disabled={!valid || busy || (mode === 'remove' && !note.trim())}>{busy ? 'Saving…' : 'Save adjustment'}</button>
      </div>
    </form>
  </Dialog>
}

function ReorderPoint({ productId, point, onSaved }) {
  const [value, setValue] = useState(String(point))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(event) {
    event.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    try {
      const updated = await request(`/inventory/${productId}/reorder-point`, { method: 'PATCH', data: { reorderPoint: Number(value) } })
      onSaved(updated)
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }
  return <form className="inventory-point" onSubmit={save}>
    {error && <span className="seller-action-error" role="alert">{error}</span>}
    <label className="seller-modal-field">Reorder point (cases)<input type="number" min="0" max="100000" step="1" inputMode="numeric" required
      value={value} onChange={event => setValue(event.target.value)} disabled={busy} /></label>
    <button className="seller-button" type="submit" disabled={busy || value === '' || Number(value) === point}>{busy ? 'Saving…' : 'Save point'}</button>
    <p>Low stock is flagged when available cases reach this point.</p>
  </form>
}

function StockDetail({ data, close, refresh, saved, origin, notice }) {
  const { product, position, commitments, movements } = data
  const [adjusting, setAdjusting] = useState(false)
  const heading = useRef(null)
  useEffect(() => {
    if (window.matchMedia('(max-width: 1080px)').matches) heading.current?.focus({ preventScroll: true })
  }, [])
  return <section className="seller-panel inventory-detail" aria-label={`Stock for ${product.name}`}>
    <div className="inventory-detail-header">
      <button type="button" className="inventory-back seller-button" onClick={close}><ArrowLeft size={17} /> Back to inventory</button>
      {origin && <a href={orderLink(origin)} className="inventory-return"><ArrowLeft size={15} /> Return to order</a>}
      <div className="inventory-detail-title"><ProductPhoto image={product.image} seller />
        <div><h2 ref={heading} tabIndex={-1}>{product.name}</h2><p>{product.sku} · {product.pack}{product.location ? ` · Bin ${product.location}` : ''}</p></div></div>
    </div>
    {notice && <p className="inventory-success" role="status"><PackageCheck size={17} /> {notice}</p>}
    <dl className="inventory-balance">
      <div><dt>On hand</dt><dd>{count(position.stock)}</dd></div>
      <div><dt>Reserved</dt><dd>{count(position.reserved)}</dd></div>
      <div><dt>Available</dt><dd>{count(position.available)}</dd></div>
    </dl>
    {position.shortage > 0 && <p className="inventory-warning inventory-detail-warning"><TriangleAlert size={17} /> {count(position.shortage)} {position.shortage === 1 ? 'case' : 'cases'} short for open orders</p>}
    <div className="inventory-adjust-action"><button type="button" className="seller-button seller-button-primary" onClick={() => setAdjusting(true)}>
      <SlidersHorizontal size={17} /> Adjust stock</button></div>
    <details className="inventory-point-details">
      <summary>Reorder point <strong>{count(position.reorderPoint)} cases</strong></summary>
      <ReorderPoint key={position.reorderPoint} point={position.reorderPoint} productId={product.id} onSaved={result => saved(result, 'Reorder point saved.')} />
    </details>
    <div className="inventory-subsection">
      <header><h3>Open orders</h3><span>{count(position.reserved)} cases reserved</span></header>
      {commitments.length ? <ul className="inventory-events">
        {commitments.map(order => <li key={order.id}><a href={orderLink(order.id)} className="inventory-event-link">
          <span><strong>{order.number}</strong><small>{order.customerName}</small></span>
          <span><strong>{count(order.qty)} ordered</strong><small className={order.shortage ? 'inventory-short-text' : ''}>{order.shortage ? `${count(order.shortage)} short` : `${count(order.allocated)} allocated`}</small></span>
          <ArrowRight size={16} />
        </a></li>)}</ul> : <p className="inventory-empty">No open orders reserve this SKU.</p>}
    </div>
    <div className="inventory-subsection">
      <header><h3>Stock activity</h3></header>
      {movements.length ? <ul className="inventory-events">
        {movements.map(event => <li key={event.id} className="inventory-movement">
          <span className={`inventory-event-icon${event.change > 0 ? ' inventory-event-in' : ''}`}>{event.change > 0 ? <ArrowDownRight size={17} /> : <ArrowUpRight size={17} />}</span>
          <span><strong>{event.orderId ? <a href={orderLink(event.orderId)}>{movementLabels[event.kind]} · ORD-{String(event.orderId).padStart(4, '0')}</a> : movementLabels[event.kind]}</strong>
            <small>{date.format(new Date(event.createdAt))}</small>{event.note && <small>{event.note}</small>}</span>
          <span className="inventory-movement-count"><strong>{event.change > 0 ? '+' : event.change < 0 ? '−' : ''}{count(Math.abs(event.change))}</strong><small>{count(event.onHand)} on hand</small></span>
        </li>)}</ul> : <p className="inventory-empty">Stock changes recorded here will appear with their reason and date.</p>}
    </div>
    {adjusting && <Adjustment data={data} refresh={refresh} close={() => setAdjusting(false)} onSaved={result => {
      setAdjusting(false); saved(result, 'Stock updated.')
    }} />}
  </section>
}

function StockRow({ item, active, select }) {
  const status = item.shortage ? { label: `${count(item.shortage)} short`, tone: 'short' }
    : !item.active ? { label: 'Hidden', tone: 'quiet' }
      : item.available === 0 ? { label: 'Out of stock', tone: 'short' }
        : item.low ? { label: 'Low stock', tone: 'low' }
          : null
  return <button className="inventory-row" type="button" aria-pressed={active} onClick={select}>
    <ProductPhoto image={item.image} seller />
    <span className="inventory-row-identity"><strong>{item.name}</strong><small>{item.sku} · {item.pack}</small>
      {item.location && <small className="inventory-bin">Bin {item.location}</small>}</span>
    <span className="inventory-row-position"><strong>{count(item.available)} available</strong>
      <small>{count(item.stock)} on hand · {count(item.reserved)} reserved</small>
      {status && <span className={`inventory-status inventory-status-${status.tone}`}>{status.label}</span>}</span>
    <ChevronRight className="inventory-row-arrow" size={18} aria-hidden="true" />
  </button>
}

export default function Inventory({ initialFilter, initialId, origin }) {
  const query = useQuery()
  const [filter, setFilter] = useState(statuses.some(option => option.id === initialFilter) ? initialFilter : 'all')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState(initialId)
  const [revision, setRevision] = useState(0)
  const [notice, setNotice] = useState('')
  const [updated, setUpdated] = useState(null)
  const searchRef = useRef(null)
  const lastRow = useRef(null)
  const list = useResource(`/inventory?${new URLSearchParams({ q: query.value, filter, page })}`, revision)
  const detail = useResource(selected ? `/inventory/${encodeURIComponent(selected)}` : null, revision)
  const detailData = detail.refreshing && updated?.product.id === selected ? updated : detail.data
  const total = list.data?.total ?? 0
  const summary = list.data?.summary
  const pages = Math.max(1, Math.ceil(total / (list.data?.limit ?? 18)))
  const searching = query.pending || list.loading

  function refresh() { setUpdated(null); setRevision(value => value + 1) }
  function select(id) {
    setSelected(id)
    setNotice('')
    setUpdated(null)
    if (window.matchMedia('(max-width: 1080px)').matches) window.scrollTo(0, 0)
  }

  return <div className={`inventory-page${selected ? ' inventory-show-detail' : ''}`}>
    <header className="inventory-heading">
      <div><h1>Inventory</h1><p>Find a SKU, see what is reserved and update stock in cases.</p></div>
      <button type="button" className="seller-button inventory-refresh" disabled={searching || list.refreshing} onClick={refresh}><RefreshCw size={16} /> {list.refreshing ? 'Refreshing…' : 'Refresh'}</button>
    </header>
    <section className="inventory-filters" aria-label="Stock filters">
      {statuses.map(({ id, name, total, unit, icon: Icon }) => <button className={`inventory-filter inventory-filter-${id}`} type="button" key={id} aria-pressed={filter === id}
        onClick={() => { setFilter(id); setPage(1); select(null) }}>
        <span className="inventory-filter-title"><Icon size={17} aria-hidden="true" /> {name}</span>
        <strong>{summary ? count(summary[total]) : '—'}</strong><small>{unit}</small>
      </button>)}
    </section>
    <div className="inventory-split">
      <section className="seller-panel inventory-list" aria-label="Inventory products">
        <div className="inventory-list-header">
          <label className="seller-search"><Search size={18} aria-hidden="true" />
            <input ref={searchRef} type="search" aria-label="Find product, SKU or bin" placeholder="Find product, SKU or bin" value={query.text}
              onChange={event => { query.setText(event.target.value); setPage(1) }} />
          </label>
          <span aria-live="polite">{searching ? 'Searching…' : `${count(total)} ${total === 1 ? 'result' : 'results'}`}</span>
        </div>
        {searching ? <StateMessage>Loading inventory…</StateMessage> : list.error ? <StateMessage error retry={refresh}>{list.error}</StateMessage>
          : list.data?.items.length ? <div className="inventory-rows">
            {list.data.items.map(item => <StockRow item={item} key={item.id} active={selected === item.id} select={event => {
              lastRow.current = event.currentTarget; select(item.id)
            }} />)}
          </div> : <p className="inventory-empty">No products match this view.</p>}
        {!searching && pages > 1 && <div className="inventory-pagination">
          <span>Page {page} of {pages}</span>
          <button type="button" className="seller-button" aria-label="Previous inventory page" disabled={page <= 1} onClick={() => setPage(value => value - 1)}><ChevronLeft size={18} /></button>
          <button type="button" className="seller-button" aria-label="Next inventory page" disabled={page >= pages} onClick={() => setPage(value => value + 1)}><ChevronRight size={18} /></button>
        </div>}
      </section>
      <div className="inventory-inspector">
        {selected ? detail.error ? <StateMessage error retry={refresh}>{detail.error} <button type="button" className="seller-button" onClick={() => select(null)}>Back to inventory</button></StateMessage>
          : detailData ? <StockDetail key={selected} data={detailData} origin={origin} notice={notice} refresh={refresh}
            close={() => { select(null); window.scrollTo(0, 0); requestAnimationFrame(() => {
              (lastRow.current?.isConnected ? lastRow.current : searchRef.current)?.focus({ preventScroll: true })
            }) }}
            saved={(next, message) => { setUpdated(next); setNotice(message); setRevision(value => value + 1) }} />
            : <StateMessage>Loading stock details…</StateMessage>
            : <div className="inventory-inspector-empty"><Box size={28} strokeWidth={1.5} /><p>Select a product to see its open orders and stock activity.</p></div>}
      </div>
    </div>
  </div>
}
