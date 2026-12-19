import { useEffect, useRef, useState } from 'react'
import {
  ArrowDownToLine, Bell, Check, ChevronLeft, ChevronRight,
  CircleAlert, ClipboardCheck, Clock3, FileText, ListChecks, Mail, Package, Phone, Plus, Search, Store,
  Tags, TriangleAlert, Upload, Users, X,
} from 'lucide-react'
import './seller.css'
import { OperationsDashboard, TaxWorkspace } from './Admin.jsx'
import { AddOrderLine, contactLinks, CreateProduct, OrderContact, readyForPickup } from './SellerActions.jsx'
import { ProductPhoto } from './buyer-components.jsx'

import { API, request, usePost, useQuery, useResource } from './seller-api.js'
import Inventory from './Inventory.jsx'
import OrderAlerts from './OrderAlerts.jsx'

const currency = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' })
const calendar = new Intl.DateTimeFormat('en-AU', { dateStyle: 'medium', timeZone: 'Australia/Sydney' })
const aud = cents => currency.format((cents ?? 0) / 100)
const date = value => value ? calendar.format(new Date(value)) : '—'
const timelineDate = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', dateStyle: 'medium', timeStyle: 'short' })
const cases = qty => `${qty} ${qty === 1 ? 'case' : 'cases'}`
const billingEmail = customer => customer.email || 'No billing email'

function orderPriority(a, b) {
  const aReady = a.status === 'submitted'
  const bReady = b.status === 'submitted'
  if (aReady !== bReady) return aReady ? -1 : 1
  return aReady ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt)
}

function missingCases(order) {
  return order.status === 'submitted' ? order.lines.reduce((total, line) => total + Math.max(0, line.qty - line.available), 0) : 0
}

function dollarsToCents(value) {
  const amount = String(value).trim()
  if (!/^\d+(\.\d{1,2})?$/.test(amount)) return NaN
  const [whole, fraction = ''] = amount.split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}

function SellerHeading({ title, description, children }) {
  return <header className="seller-heading">
    <div><h1>{title}</h1><p>{description}</p></div>
    {children && <div className="seller-heading-actions">{children}</div>}
  </header>
}

function SellerButton({ children, icon: Icon, primary, className = '', ...props }) {
  return <button type="button" className={`seller-button${primary ? ' seller-button-primary' : ''} ${className}`} {...props}>
    {Icon && <Icon size={16} aria-hidden="true" />}{children}
  </button>
}

function SellerLink({ children, href, icon: Icon, className = '' }) {
  return <a className={`seller-button ${className}`} href={href}>
    {Icon && <Icon size={16} aria-hidden="true" />}{children}
  </a>
}

function SellerSearch({ value, setValue, placeholder }) {
  return <label className="seller-search">
    <Search size={17} aria-hidden="true" />
    <input aria-label={placeholder} type="search" value={value} onChange={event => setValue(event.target.value)} placeholder={placeholder} />
    {value && <button type="button" aria-label="Clear search" onClick={() => setValue('')}><X size={15} /></button>}
  </label>
}

function Badge({ status }) {
  const labels = { submitted: 'To pick', invoiced: 'Invoiced', ready: 'Ready for pickup', collected: 'Collected', closed: 'Unfilled', open: 'Open', unpaid: 'Unpaid', partial: 'Part paid', partially_paid: 'Part paid', paid: 'Paid', overdue: 'Overdue', credited: 'Credited', active: 'Active', inactive: 'Hidden' }
  return <span className={`seller-badge seller-badge-${status}`}><span aria-hidden="true" />{labels[status] ?? String(status).replaceAll('_', ' ')}</span>
}

function Notice({ error, children }) {
  return <div className={`seller-notice${error ? ' seller-notice-error' : ''}`} role={error ? 'alert' : 'status'}>
    {error ? <CircleAlert size={17} /> : <Check size={17} />}{children}
  </div>
}

function Empty({ icon: Icon, title, text }) {
  return <div className="seller-empty">{Icon && <Icon size={25} aria-hidden="true" />}<strong>{title}</strong>{text && <p>{text}</p>}</div>
}

function ResourceState({ resource, children }) {
  if (resource.error) return <Notice error>{resource.error}</Notice>
  if (resource.loading) return <div className="seller-loading" role="status">Loading…</div>
  return children
}

function Metrics({ metrics }) {
  return <div className="seller-metrics">
    {metrics.map(({ label, value, icon: Icon }) => <div className="seller-metric" key={label}>
      <span className="seller-metric-icon"><Icon aria-hidden="true" size={18} /></span>
      <div><strong>{value}</strong><span>{label}</span></div>
    </div>)}
  </div>
}

function Filters({ value, options, onChange }) {
  return <div className="seller-filters" role="group" aria-label="Filters">
    {options.map(([key, title]) => <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>{title}</button>)}
  </div>
}

function csvCell(value) {
  const text = String(value ?? '')
  const safe = typeof value === 'string' && /^[=+\-@\t\r\n]/.test(text) ? "'" + text : text
  return `"${safe.replaceAll('"', '""')}"`
}

function downloadCsv(filename, rows) {
  const content = rows.map(row => row.map(csvCell).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 500)
}

function OrderDetail({ order, onSaved, navigate, close, refreshing }) {
  const [quantities, setQuantities] = useState({})
  const [view, setView] = useState('items')
  const [dialog, setDialog] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const notifyButton = useRef(null)
  const confirmedHere = useRef(false)
  const post = usePost()
  const working = Boolean(busy) || refreshing
  const complete = order.status !== 'submitted'
  const ready = readyForPickup(order)
  const contact = contactLinks(order)
  const max = line => Math.min(line.qty, line.available ?? line.qty)
  const getQty = line => quantities[line.productId] ?? String(Math.min(max(line), order.pickProgress[line.productId] ?? line.qty))
  const checked = line => order.pickProgress[line.productId] === Number(getQty(line)) && getQty(line) !== '' && Number(getQty(line)) <= max(line)
  const progress = order.lines.filter(checked).length
  const noSupply = order.lines.every(line => Number(getQty(line)) === 0)
  const exceptions = order.lines.filter(line => (complete ? line.suppliedQty : Number(getQty(line))) !== line.qty).length
  const invalid = order.lines.some(line => {
    const quantity = Number(getQty(line))
    return getQty(line) === '' || !Number.isInteger(quantity) || quantity < 0 || quantity > max(line)
  })
  const orderedLines = [...order.lines].sort((a, b) => (a.location || 'ZZZ').localeCompare(b.location || 'ZZZ', 'en-AU', { numeric: true }))
  const displayLines = view === 'issues' ? orderedLines.filter(line => (complete ? line.suppliedQty : Number(getQty(line))) !== line.qty) : orderedLines

  useEffect(() => {
    if (ready && confirmedHere.current) {
      confirmedHere.current = false
      notifyButton.current?.focus({ preventScroll: true })
    }
  }, [ready])

  function handleError(err) {
    setError(err.message)
    setSuccess('')
    if (err.status === 409) onSaved()
  }

  async function lineCheck(line) {
    if (working) return
    setBusy(line.productId)
    setError('')
    try {
      await request(`/orders/${order.id}/pick`, { method: 'PATCH', data: { productId: line.productId, qty: checked(line) ? null : Number(getQty(line)) } })
      onSaved()
    } catch (err) { handleError(err) }
    finally { setBusy('') }
  }

  async function collect() {
    if (working) return
    setBusy('collection')
    setError('')
    try {
      await post(`/orders/${order.id}/collection`, {})
      setSuccess('Order marked collected.')
      onSaved()
    } catch (err) { handleError(err) }
    finally { setBusy('') }
  }

  async function pickingList() {
    setBusy('picking')
    setError('')
    try {
      const { lines } = await request(`/orders/${order.id}/picking-list`)
      downloadCsv(`${order.number}-picking-list.csv`, [
        ['Location', 'SKU', 'Product', 'Pack', 'Cases ordered', 'Cases available'],
        ...lines.map(line => [line.location, line.sku, line.name, line.pack, line.qty, line.available]),
      ])
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  async function confirm(event) {
    event.preventDefault()
    if (working || invalid || complete) return
    setBusy('confirm')
    setError('')
    try {
      const response = await post(`/orders/${order.id}/confirm`, {
        lines: order.lines.map(line => ({ productId: line.productId, qty: Number(getQty(line)) })),
      })
      confirmedHere.current = Boolean(response.invoice)
      setSuccess(response.invoice ? `${response.invoice.number} created from supplied quantities.` : 'Order closed with zero supplied cases.')
      onSaved()
    } catch (err) {
      handleError(err)
    } finally {
      setBusy('')
    }
  }

  return <section className="seller-panel seller-detail" aria-label={`Order ${order.number}`}>
    <button type="button" className="seller-pick-back" onClick={close}><ChevronLeft size={19} /> Back to orders</button>
    <div className="seller-panel-head">
      <div className="seller-detail-titles"><h2>{order.number}</h2><p>{order.customerName} · {date(order.createdAt)}{order.reference ? ` · PO ${order.reference}` : ''}</p></div>
      <div className="seller-detail-controls"><Badge status={pickupStatus(order)} /></div>
    </div>
    <div className="seller-contact-bar">
      {contact.call && <SellerLink icon={Phone} href={contact.call}>Call customer</SellerLink>}
      {contact.email && <SellerLink icon={Mail} href={contact.email}>Email customer</SellerLink>}
      <SellerButton onClick={() => setDialog('contact')}>{contact.call || contact.email ? 'Contact options' : 'Add contact details'}</SellerButton>
      {!complete && <SellerButton className="seller-add-item-action" icon={Plus} onClick={() => setDialog('item')}>Add item</SellerButton>}
    </div>
    <form onSubmit={confirm}>
      <div className="seller-pick-head"><div><h3>{complete ? 'Supplied items' : 'Pick for collection'}</h3><p>{order.lineCount} lines · {cases(order.unitCount)} ordered</p></div>
        {!complete && <SellerButton icon={ListChecks} disabled={Boolean(busy)} onClick={pickingList}>Picking list</SellerButton>}
      </div>
      {!complete && <div className="seller-pick-progress"><progress value={progress} max={order.lineCount} aria-label="Lines checked" /><span>{progress}/{order.lineCount} checked</span></div>}
      <div className="seller-pick-filters"><Filters value={view} options={[[ 'items', 'All items' ], [ 'issues', `Exceptions (${exceptions})` ]]} onChange={setView} /></div>
      {error && <div className="seller-detail-message"><Notice error>{error}</Notice></div>}
      {success && <div className="seller-detail-message"><Notice>{success}</Notice></div>}
      {!!displayLines.length && <div className="seller-pick-grid seller-pick-labels" aria-hidden="true"><span>Product</span><span>Ordered</span><span>Supplied</span>{!complete && <span>Check</span>}</div>}
      {!displayLines.length && <p className="seller-no-exceptions">No quantity exceptions.</p>}
      {displayLines.map(line => <div className={`seller-pick-grid seller-pick-row${checked(line) ? ' line-checked' : ''}`} key={line.productId}>
        <div className="seller-row-name"><strong>{line.name}</strong><small>{line.pack} · {line.sku}{line.location ? ` · ${line.location}` : ''}</small>
          {!complete && line.available < line.qty && <div className="seller-line-stock">
            <span className="seller-stock-note">{cases(line.qty - line.available)} short</span>
            <a href={`#/seller/inventory?${new URLSearchParams({ id: line.productId, order: order.id })}`} aria-label={`Check stock for ${line.name}`}>Check stock</a>
          </div>}
        </div>
        <span>{line.qty}</span>
        {complete ? <strong>{line.suppliedQty ?? 0}</strong> : <>
          <input type="number" inputMode="numeric" aria-label={`Supplied cases for ${line.name}`} min="0" max={max(line)} step="1" value={getQty(line)} onChange={event => setQuantities(current => ({ ...current, [line.productId]: event.target.value }))} required />
          <button type="button" className="seller-pick-check" aria-label={`Check ${line.name} · ${line.sku}`} aria-pressed={checked(line)}
            disabled={working || getQty(line) === '' || !Number.isInteger(Number(getQty(line))) || Number(getQty(line)) < 0 || Number(getQty(line)) > max(line)}
            onClick={() => lineCheck(line)}><Check size={17} /></button>
        </>}
      </div>)}
      <div className="seller-detail-footer seller-pick-footer">
        {complete ? <>
          <div><span>Supplied quantity</span><strong>{cases(order.lines.reduce((sum, line) => sum + (line.suppliedQty ?? 0), 0))}</strong></div>
          <div className="seller-pick-footer-actions">
            {order.invoiceId != null && <SellerButton icon={FileText} onClick={() => navigate('invoices', order.invoiceId)}>View invoice</SellerButton>}
            {order.status === 'invoiced' && !order.collectedAt && <SellerButton primary={!ready} icon={Check} disabled={working} onClick={collect}>Mark collected</SellerButton>}
            {ready && <SellerButton ref={notifyButton} primary icon={Mail} disabled={working} onClick={() => setDialog('contact')}>Notify customer</SellerButton>}
          </div>
        </> : <>
          <div><span>{exceptions ? `${exceptions} ${exceptions === 1 ? 'quantity exception' : 'quantity exceptions'}` : 'All ordered cases available'}</span><strong>{aud(order.total)} ordered</strong></div>
          <SellerButton primary type="submit" icon={Check} disabled={invalid || working}>{busy === 'confirm' ? 'Confirming…' : noSupply ? 'Close unfilled order' : 'Confirm & invoice'}</SellerButton>
        </>}
      </div>
    </form>
    <details className="seller-order-timeline">
      <summary>Order timeline</summary>
      <ol><li><strong>Order received</strong><time dateTime={order.createdAt}>{timelineDate.format(new Date(order.createdAt))}</time></li>
        {order.invoiceIssuedAt && <li><strong>{order.fulfilledAt ? 'Ready for pickup · invoice issued' : 'Invoice issued'}</strong><time dateTime={order.invoiceIssuedAt}>{timelineDate.format(new Date(order.invoiceIssuedAt))}</time></li>}
        {order.status === 'closed' && order.fulfilledAt && <li><strong>Closed unfilled</strong><time dateTime={order.fulfilledAt}>{timelineDate.format(new Date(order.fulfilledAt))}</time></li>}
        {order.collectedAt && <li><strong>Collected</strong><time dateTime={order.collectedAt}>{timelineDate.format(new Date(order.collectedAt))}</time></li>}
      </ol>
    </details>
    {dialog === 'contact' && <OrderContact order={order} request={request} close={() => setDialog('')} onSaved={() => {
      setDialog(''); setSuccess('Customer contact details saved.'); onSaved()
    }} />}
    {dialog === 'item' && <AddOrderLine order={order} request={request} post={post} money={aud} close={() => setDialog('')} onSaved={() => {
      setDialog(''); setView('items'); setSuccess('Item added to the order.'); onSaved()
    }} />}
  </section>
}

function pickupStatus(order) {
  if (order.status !== 'invoiced') return order.status
  return order.collectedAt ? 'collected' : order.fulfilledAt ? 'ready' : 'invoiced'
}

function Orders({ navigate, focusOrder, status }) {
  const [revision, setRevision] = useState(0)
  const [filter, setFilter] = useState(['submitted', 'ready', 'shortage'].includes(status) ? status : 'all')
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(20)
  const [selected, setSelected] = useState(focusOrder)
  const [phoneDetail, setPhoneDetail] = useState(Boolean(focusOrder))
  const queue = useResource('/orders', revision)
  const orders = queue.data?.orders ?? []
  const search = query.trim().toLowerCase()
  const shortages = new Map(orders.map(order => [order.id, missingCases(order)]))
  const visible = orders.filter(order => (filter === 'all' || pickupStatus(order) === filter || (filter === 'shortage' && shortages.get(order.id) > 0))
    && (!search || [order.number, order.customerName, order.reference, ...order.lines.flatMap(line => [line.sku, line.name])].some(value => value?.toLowerCase().includes(search))))
    .sort(filter === 'ready' ? (a, b) => a.fulfilledAt.localeCompare(b.fulfilledAt) : orderPriority)
  const currentId = orders.some(order => order.id === selected) ? selected : visible[0]?.id
  const detail = useResource(currentId ? `/orders/${currentId}` : null, revision)
  const panel = useRef(null)
  const detailOrder = detail.data?.order
  const waiting = orders.filter(order => order.status === 'submitted')
  const shortageCount = waiting.filter(order => shortages.get(order.id) > 0).length
  const readyCount = orders.filter(order => pickupStatus(order) === 'ready').length
  const selectFilter = value => { setFilter(value); setSelected(null); setShown(20) }

  function choose(orderId) {
    setSelected(orderId)
    setPhoneDetail(true)
    if (window.matchMedia('(max-width: 1080px)').matches) window.scrollTo(0, 0)
  }

  return <>
    <div className={`seller-orders-workspace${phoneDetail ? ' show-order-detail' : ''}`}>
    <div className="seller-order-heading">
      <SellerHeading title="Orders" description="Find, pick and track warehouse pickups."><OrderAlerts /></SellerHeading>
      <div className="seller-queue-overview" role="group" aria-label="Pickup queue shortcuts">
        {[
          ['submitted', waiting.length, 'To pick', Package],
          ['shortage', shortageCount, 'Needs stock', TriangleAlert],
          ['ready', readyCount, 'Ready for pickup', Store]
        ].map(([key, value, label, Icon]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => selectFilter(key)}>
          <Icon size={17} aria-hidden="true" /><strong>{value}</strong><span>{label}</span>
        </button>)}
      </div>
    </div>
    <div className="seller-split seller-orders-split">
      <section className={`seller-panel seller-order-queue${phoneDetail ? ' seller-phone-hidden' : ''}`} aria-label="Order queue">
        <div className="seller-panel-head"><div><h2>Order queue</h2><p>{visible.length === orders.length ? `${orders.length} ${orders.length === 1 ? 'order' : 'orders'}` : `${visible.length} of ${orders.length} orders`}</p></div></div>
        <div className="seller-list-search"><SellerSearch value={query} setValue={value => { setQuery(value); setSelected(null); setShown(20) }} placeholder="Find order, customer, PO or SKU" /></div>
        <Filters value={filter} options={[[ 'all', 'All orders' ], [ 'collected', 'Collected' ], [ 'closed', 'Unfilled' ]]} onChange={selectFilter} />
        <ResourceState resource={queue}>
          {visible.length ? <div className="seller-order-list">
            {visible.slice(0, shown).map(order => <button key={order.id} className={`seller-order-row${currentId === order.id ? ' seller-selected' : ''}`} type="button" onClick={() => choose(order.id)} aria-pressed={currentId === order.id}>
              <span className="seller-row-name"><strong>{order.customerName}</strong><small>{order.number} · {date(order.createdAt)}</small></span>
              <span className="seller-order-row-meta"><Badge status={pickupStatus(order)} /><small>{order.checkedCount ? `${order.checkedCount}/${order.lineCount} checked` : cases(order.unitCount)}</small>
                {shortages.get(order.id) > 0 && <small className="seller-order-shortage">{cases(shortages.get(order.id))} short</small>}</span><ChevronRight size={16} aria-hidden="true" />
            </button>)}
            {visible.length > shown && <div className="seller-queue-more"><span>{shown} of {visible.length} shown</span>
              <SellerButton onClick={() => setShown(value => value + 20)}>Show more orders</SellerButton></div>}
          </div> : <Empty icon={Package} title={filter === 'shortage' && !query ? 'No open stock shortages' : 'No matching orders'} text={query ? 'Try another order number, business, PO or SKU.' : undefined} />}
        </ResourceState>
      </section>
      <div ref={panel} className={`seller-detail-column${phoneDetail ? '' : ' seller-phone-hidden'}`}>
        <ResourceState resource={detail}>
          {detailOrder ? <OrderDetail key={detailOrder.id} order={detailOrder} refreshing={detail.refreshing} onSaved={() => setRevision(current => current + 1)} navigate={navigate} close={() => { setPhoneDetail(false); window.scrollTo(0, 0) }} />
            : <div className="seller-panel"><Empty icon={ClipboardCheck} title="Select an order" text="Review products, case quantities and picking locations." /></div>}
        </ResourceState>
      </div>
    </div>
    </div>
  </>
}

function readCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  for (let index = 0; index < clean.length; index += 1) {
    const char = clean[index]
    if (char === '"') {
      if (quoted && clean[index + 1] === '"') {
        field += '"'
        index += 1
      } else {
        quoted = !quoted
      }
    } else if (!quoted && (char === ',' || char === '\n')) {
      row.push(field.trim())
      field = ''
      if (char === '\n') {
        if (row.some(Boolean)) rows.push(row)
        row = []
      }
    } else {
      field += char
    }
  }
  if (quoted) throw new Error('Close any open quotes in the CSV.')
  row.push(field.trim())
  if (row.some(Boolean)) rows.push(row)
  return rows
}

const productColumns = ['sku', 'stock', 'price', 'active', 'taxable', 'category']
const bulkLabels = { sku: 'SKU', stock: 'On hand', price: 'Case price', active: 'Visible', taxable: 'GST taxable', category: 'Category' }

function parseBulk(text) {
  const [headers, ...rows] = readCsv(text)
  if (!headers || !rows.length) throw new Error('Add a header and at least one product row.')
  const keys = headers.map(header => header.toLowerCase())
  if (!keys.includes('sku') || new Set(keys).size !== keys.length || keys.some(key => !productColumns.includes(key))) {
    throw new Error('Use a sku column with stock, price, active, taxable or category.')
  }
  const seen = new Set()
  return rows.map((values, index) => {
    const row = Object.fromEntries(keys.map((key, position) => [key, values[position] ?? '']))
    const invalid = message => { throw new Error(`Row ${index + 2} ${message}`) }
    if (!row.sku || values.length > keys.length) invalid('has an invalid SKU or extra columns.')
    if (seen.has(row.sku.toUpperCase())) invalid('repeats a SKU in this update.')
    seen.add(row.sku.toUpperCase())
    const update = { sku: row.sku }
    if (row.category) update.category = row.category
    if (row.stock) {
      if (!/^\d+$/.test(row.stock) || !Number.isSafeInteger(Number(row.stock))) invalid('needs a whole stock quantity of zero or more.')
      update.stock = Number(row.stock)
    }
    if (row.price) {
      const price = dollarsToCents(row.price)
      if (!Number.isSafeInteger(price)) invalid('needs a valid price in Australian dollars.')
      update.price = price
    }
    for (const column of ['active', 'taxable']) {
      if (!row[column]) continue
      const value = row[column].toLowerCase()
      if (!['true', 'false'].includes(value)) invalid(`needs true or false in ${column}.`)
      update[column] = value === 'true'
    }
    if (Object.keys(update).length === 1) invalid('has no changes.')
    return update
  })
}

function BulkProducts({ close, onSaved, sample }) {
  const [content, setContent] = useState('')
  const [updates, setUpdates] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const previewColumns = productColumns.filter(key => updates?.some(update => key in update))

  function change(value) {
    setUpdates(null)
    setError('')
    setContent(value)
  }

  async function upload(event) {
    const selected = event.target.files[0]
    event.target.value = ''
    if (!selected) return
    try {
      change(await selected.text())
    } catch {
      setError('Could not read the CSV file.')
    }
  }

  async function apply(event) {
    event.preventDefault()
    setError('')
    if (!updates) {
      try {
        setUpdates(parseBulk(content))
      } catch (err) {
        setError(err.message)
      }
      return
    }
    setBusy(true)
    try {
      await request('/products', { method: 'PATCH', data: { updates } })
      onSaved(`${updates.length} ${updates.length === 1 ? 'product' : 'products'} updated.`)
      close()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return <section className="seller-panel seller-bulk" aria-label="Bulk product update">
    <div className="seller-panel-head"><div><h2>Bulk update products</h2><p>Upload a CSV or paste rows below. Leave a field blank to keep its current value.</p></div><button type="button" className="seller-icon-btn" aria-label="Close bulk update" onClick={close}><X size={18} /></button></div>
    <form className="seller-form" onSubmit={apply}>
      {error && <Notice error>{error}</Notice>}
      <div className="seller-bulk-actions">
        <label className="seller-button seller-upload"><Upload size={16} /> Upload CSV<input type="file" accept=".csv,text/csv" onChange={upload} /></label>
        <SellerButton icon={ArrowDownToLine} onClick={() => downloadCsv('catalogue-update-template.csv', [productColumns, ...(sample ? [[sample.sku, sample.stock, (sample.price / 100).toFixed(2), Boolean(sample.active), Boolean(sample.taxable), sample.category]] : [])])}>Download template</SellerButton>
      </div>
      <label className="seller-field">CSV rows<textarea rows="5" value={content} onChange={event => change(event.target.value)} placeholder="sku,stock,price,active,taxable,category" required /></label>
      {updates && <div className="seller-bulk-preview">
        <strong role="status">{updates.length} {updates.length === 1 ? 'product' : 'products'} ready to update</strong>
        <div className="seller-table-scroll"><table className="seller-table"><thead><tr>{previewColumns.map(key => <th key={key}>{bulkLabels[key]}</th>)}</tr></thead><tbody>
          {updates.slice(0, 5).map(update => <tr key={update.sku}>{previewColumns.map(key => <td key={key}>{key in update ? key === 'price' ? aud(update[key]) : String(update[key]) : '—'}</td>)}</tr>)}
        </tbody></table></div>
        {updates.length > 5 && <span>Showing 5 of {updates.length.toLocaleString('en-AU')} updates.</span>}
      </div>}
      <div className="seller-form-actions"><SellerButton type="submit" primary disabled={busy}>{busy ? 'Applying…' : updates ? 'Apply updates' : 'Review changes'}</SellerButton></div>
    </form>
  </section>
}

function CategoryForm({ close, onSaved }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const { category } = await request('/categories', { method: 'POST', data: { name: name.trim() } })
      onSaved(`${category.name} added to categories.`)
      close()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return <section className="seller-panel seller-bulk" aria-label="Create a category">
    <div className="seller-panel-head">
      <div><h2>New category</h2><p>The category appears in the buyer catalogue once it contains an active product.</p></div>
      <button type="button" className="seller-icon-btn" aria-label="Close category form" onClick={close} disabled={busy}><X size={18} /></button>
    </div>
    <form className="seller-form" onSubmit={submit}>
      {error && <Notice error>{error}</Notice>}
      <label className="seller-field">Category name<input required maxLength={64} value={name} onChange={event => setName(event.target.value)} autoFocus /></label>
      <div className="seller-form-actions"><SellerButton type="submit" primary disabled={busy || !name.trim()}>{busy ? 'Creating…' : 'Create category'}</SellerButton></div>
    </form>
  </section>
}

function ProductDetail({ product, categories, close, onSaved, refresh, refreshing }) {
  const [draft, setDraft] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const price = draft.price ?? (product.price / 100).toFixed(2)
  const stock = draft.stock ?? String(product.stock)
  const active = draft.active ?? Boolean(product.active)
  const taxable = draft.taxable ?? Boolean(product.taxable)
  const category = draft.category ?? product.category
  const cents = dollarsToCents(price)
  const stockChanged = draft.expectedOnHand !== undefined && Number(stock) !== draft.expectedOnHand
  const changes = {
    ...(cents !== product.price ? { price: cents } : {}),
    ...(stockChanged ? { stock: Number(stock), expectedOnHand: draft.expectedOnHand } : {}),
    ...(active !== product.active ? { active } : {}),
    ...(taxable !== product.taxable ? { taxable } : {}),
    ...(category !== product.category ? { category } : {})
  }
  const canSave = !busy && !refreshing && Object.keys(changes).length > 0 && Number.isSafeInteger(cents)
    && stock !== '' && Number.isSafeInteger(Number(stock)) && Number(stock) >= 0 && Number(stock) <= 100000
  const change = (field, value) => setDraft(current => ({ ...current, [field]: value }))

  async function submit(event) {
    event.preventDefault()
    if (!canSave) return
    setError('')
    setBusy(true)
    try {
      await request('/products', { method: 'PATCH', data: { updates: [{ id: product.id, ...changes }] } })
      onSaved(`${product.name} updated.`)
      close()
    } catch (err) {
      setError(err.message)
      if (err.status === 409 && stockChanged) {
        setDraft(({ stock: discardedStock, expectedOnHand, ...otherEdits }) => otherEdits)
        refresh()
      }
    } finally {
      setBusy(false)
    }
  }

  return <section className="seller-panel seller-detail" aria-label="Edit product">
    <div className="seller-panel-head"><div className="seller-product-identity"><ProductPhoto image={product.image} seller />
      <div><h2>{product.name}</h2><p>{product.sku} · {product.pack}</p></div></div>
      <button type="button" className="seller-icon-btn" aria-label="Close product editor" onClick={close}><X size={18} /></button></div>
    <form className="seller-form" onSubmit={submit}>
      {error && <Notice error>{error}</Notice>}
      <div className="seller-field-pair">
        <label className="seller-field">Case price (ex GST)<input inputMode="decimal" value={price} onChange={event => change('price', event.target.value)} required /></label>
        <label className="seller-field">On-hand stock (cases)<input type="number" min="0" max="100000" step="1" value={stock}
          onChange={event => {
            const value = event.target.value
            setDraft(current => ({ ...current, stock: value, expectedOnHand: current.expectedOnHand ?? product.stock }))
          }} required /></label>
      </div>
      {product.reserved > 0 && <p className="seller-stock-context">{cases(product.reserved)} reserved · {cases(Math.max(0, Number(stock) - product.reserved))} available for new orders</p>}
      <label className="seller-field">Category<select value={category} onChange={event => change('category', event.target.value)}>
        {categories.map(name => <option key={name}>{name}</option>)}
      </select></label>
      <div className="seller-field-pair">
        <label className="seller-field">Availability<select value={String(active)} onChange={event => change('active', event.target.value === 'true')}><option value="true">Active</option><option value="false">Hidden</option></select></label>
        <label className="seller-field">GST classification<select value={String(taxable)} onChange={event => change('taxable', event.target.value === 'true')}><option value="false">GST-free</option><option value="true">Taxable</option></select></label>
      </div>
      <a className="seller-tax-lookup" href="https://www.ato.gov.au/calculators-and-tools/gst-food-and-beverage-search-tool" target="_blank" rel="noopener noreferrer">Check this product with the ATO</a>
      <div className="seller-form-actions"><SellerButton type="submit" primary disabled={!canSave}>{busy ? 'Saving…' : 'Save product'}</SellerButton></div>
    </form>
  </section>
}

function Catalogue({ initialStock }) {
  const query = useQuery()
  const create = usePost()
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState('')
  const [form, setForm] = useState('')
  const [category, setCategory] = useState('')
  const [stock, setStock] = useState(initialStock === 'out' ? 'out' : '')
  const [revision, setRevision] = useState(0)
  const [notice, setNotice] = useState('')
  const editor = useRef(null)
  const limit = 15
  const filters = new URLSearchParams({ q: query.value, category, stock, page, limit })
  const result = useResource(`/products?${filters}`, revision)
  const directory = useResource('/categories', revision)
  const categories = directory.data?.categories?.map(entry => entry.name) ?? result.data?.categories ?? []
  const products = query.pending ? [] : result.data?.products ?? []
  const total = result.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / limit))
  const product = products.find(candidate => candidate.id === selected)

  useEffect(() => {
    if (product && window.matchMedia('(max-width: 960px)').matches) editor.current?.scrollIntoView({ block: 'nearest' })
  }, [product?.id])

  function save(message) {
    setRevision(current => current + 1)
    setNotice(message)
  }

  return <>
    <SellerHeading title="Catalogue" description="Manage categories, case prices and product availability.">
      <SellerButton primary icon={Plus} onClick={() => setForm('product')}>Add product</SellerButton>
      <SellerButton icon={Upload} onClick={() => setForm(current => current === 'bulk' ? '' : 'bulk')} aria-expanded={form === 'bulk'}>Bulk update</SellerButton>
      <SellerButton icon={Plus} onClick={() => setForm(current => current === 'category' ? '' : 'category')} aria-expanded={form === 'category'}>New category</SellerButton>
    </SellerHeading>
    {notice && <Notice>{notice}</Notice>}
    {form === 'category' && <CategoryForm close={() => setForm('')} onSaved={save} />}
    {form === 'bulk' && <BulkProducts close={() => setForm('')} onSaved={save} sample={products[0]} />}
    {form === 'product' && <CreateProduct categories={categories} create={create} toCents={dollarsToCents} close={() => setForm('')} onSaved={item => {
      setForm(''); setCategory(''); setStock(''); setPage(1); query.setText(item.sku); setSelected(item.id)
      save(`${item.name} added${item.active ? ' to the buyer catalogue' : ' as a hidden product'}.`)
    }} />}
    <div className={product ? 'seller-split seller-catalogue-split' : ''}>
      <section className="seller-panel" aria-label="Catalogue products">
        <div className="seller-panel-head seller-toolbar seller-catalogue-toolbar">
          <SellerSearch value={query.text} setValue={value => { query.setText(value); setPage(1); setSelected('') }} placeholder="Product or SKU" />
          <select aria-label="Filter by category" value={category} onChange={event => { setCategory(event.target.value); setPage(1); setSelected('') }}>
            <option value="">All categories</option>{categories.map(name => <option key={name}>{name}</option>)}
          </select>
          <select aria-label="Filter by stock" value={stock} onChange={event => { setStock(event.target.value); setPage(1); setSelected('') }}>
            <option value="">All stock</option><option value="out">Out of stock</option>
          </select>
          <span className="seller-muted seller-count">{query.pending || result.loading ? 'Searching…' : `${total.toLocaleString('en-AU')} ${total === 1 ? 'product' : 'products'}`}</span>
        </div>
        <ResourceState resource={query.pending ? { loading: true } : result}>
          {products.length ? <div className="seller-table-scroll">
            <table role="table" className="seller-table seller-products-table"><thead role="rowgroup"><tr role="row"><th role="columnheader">Product</th><th role="columnheader">Available</th><th role="columnheader">Case price</th><th role="columnheader">Status</th><th role="columnheader"><span className="seller-sr-only">Edit</span></th></tr></thead>
              <tbody role="rowgroup">{products.map(item => <tr role="row" key={item.id} className={selected === item.id ? 'seller-table-selected' : ''}>
                <td role="cell"><button className="seller-table-text-button seller-product-identity" type="button" onClick={() => setSelected(item.id)}>
                  <ProductPhoto image={item.image} seller /><span className="seller-row-name"><strong>{item.name}</strong><small>{item.brand} · {item.pack} · {item.sku}</small></span></button></td>
                <td role="cell" data-mobile-label="Available"><div className="seller-stock-cell"><span className={(item.availableStock ?? item.stock) === 0 ? 'seller-out-of-stock' : ''}>{item.availableStock ?? item.stock}</span>{item.reserved > 0 && <small>{item.stock} on hand</small>}</div></td>
                <td role="cell" data-mobile-label="Case price">{aud(item.price)}</td><td role="cell"><Badge status={item.active ? 'active' : 'inactive'} /></td>
                <td role="cell"><button className="seller-icon-btn" type="button" aria-label={`Edit ${item.name} · ${item.sku}`} onClick={() => setSelected(item.id)}><ChevronRight size={16} /></button></td>
              </tr>)}</tbody>
            </table>
          </div> : <Empty icon={Tags} title="No matching products" text="Try a product name, brand or SKU." />}
          {total > 0 && <div className="seller-pagination"><span>{(page - 1) * limit + 1}–{Math.min(page * limit, total)} of {total.toLocaleString('en-AU')}</span><div>
            <button className="seller-icon-btn" type="button" aria-label="Previous product page" disabled={page === 1} onClick={() => { setPage(current => current - 1); setSelected('') }}><ChevronLeft size={17} /></button>
            <button className="seller-icon-btn" type="button" aria-label="Next product page" disabled={page >= pages} onClick={() => { setPage(current => current + 1); setSelected('') }}><ChevronRight size={17} /></button>
          </div></div>}
        </ResourceState>
      </section>
      {product && <div className="seller-product-editor" ref={editor}><ProductDetail key={product.id} product={product} categories={categories}
        close={() => setSelected('')} onSaved={save} refreshing={result.refreshing} refresh={() => setRevision(value => value + 1)} /></div>}
    </div>
  </>
}

function AccountPricing({ customer, onSaved }) {
  const [sku, setSku] = useState('')
  const [price, setPrice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const cents = dollarsToCents(price)

  async function update(productId, amount) {
    await request(`/customers/${customer.id}/prices`, { method: 'PATCH', data: { prices: [{ productId, price: amount }] } })
  }

  async function submit(event) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const { products } = await request(`/products?q=${encodeURIComponent(sku.trim())}&limit=15`)
      const product = products.find(item => item.sku.toLowerCase() === sku.trim().toLowerCase())
      if (!product) throw new Error('Enter the exact SKU from the catalogue.')
      await update(product.id, cents)
      setSku('')
      setPrice('')
      onSaved(`Account price saved for ${product.name}.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function remove(productId) {
    setError('')
    setBusy(true)
    try {
      await update(productId, null)
      onSaved('Account price removed.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return <div className="seller-form-section seller-account-prices">
    <h3>SKU pricing</h3><p>Set the account price before volume discounts.</p>
    {error && <Notice error>{error}</Notice>}
    {customer.prices?.length > 0 && <ul className="seller-price-list">{customer.prices.map(item => <li key={item.productId}>
      <div><strong>{item.name ?? item.sku ?? item.productId}</strong>{item.name && item.sku && <small>{item.sku}</small>}</div><strong>{aud(item.price)}</strong><button type="button" className="seller-icon-btn" aria-label={`Remove price for ${item.sku ?? item.productId}`} disabled={busy} onClick={() => remove(item.productId)}><X size={15} /></button>
    </li>)}</ul>}
    <form onSubmit={submit} className="seller-account-price-form">
      <label className="seller-field">SKU<input value={sku} onChange={event => setSku(event.target.value)} required /></label>
      <label className="seller-field">Case price (ex GST)<input inputMode="decimal" value={price} onChange={event => setPrice(event.target.value)} required /></label>
      <SellerButton type="submit" icon={Plus} disabled={busy || !Number.isSafeInteger(cents)}>Set price</SellerButton>
    </form>
  </div>
}

function CustomerDetail({ customer, close, onSaved, creating, refreshing }) {
  const [edits, setEdits] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const post = usePost()
  const original = { name: customer?.name ?? '', email: customer?.email ?? '', phone: customer?.phone ?? '', abn: customer?.abn ?? '', terms: customer?.terms ?? 14, discountBps: customer?.discountBps ?? 0 }
  const form = { ...original, discount: original.discountBps / 100, ...edits }
  const discountBps = dollarsToCents(form.discount)
  const change = key => event => {
    const value = event.target.value
    setEdits(current => ({ ...current, [key]: value }))
  }
  const values = { name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim(), abn: form.abn.trim(), terms: Number(form.terms), discountBps }
  const data = creating ? values : Object.fromEntries(Object.entries(values).filter(([key, value]) => value !== original[key]))

  async function submit(event) {
    event.preventDefault()
    if (busy || refreshing || !Object.keys(data).length) return
    setBusy(true)
    setError('')
    try {
      const { customer: saved } = creating ? await post('/customers', data) : await request(`/customers/${customer.id}`, { method: 'PATCH', data })
      setEdits({})
      onSaved(`${saved.name} ${creating ? 'created' : 'updated'}.`, saved.id)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return <section className="seller-panel seller-detail" aria-label={creating ? 'New customer' : `Account for ${customer.name}`}>
    <div className="seller-panel-head">
      <div><h2>{creating ? 'New business account' : customer.name}</h2><p>{creating ? 'Set billing details and default payment terms.' : billingEmail(customer)}</p></div>
      <button className="seller-icon-btn" type="button" aria-label="Close account details" onClick={close}><X size={18} /></button>
    </div>
    <form className="seller-form" onSubmit={submit}>
      {error && <Notice error>{error}</Notice>}
      <div className="seller-field-pair"><label className="seller-field">Business name<input value={form.name} onChange={change('name')} maxLength="100" required /></label><label className="seller-field">Billing email<input type="email" value={form.email} onChange={change('email')} maxLength="160" /></label></div>
      <div className="seller-field-pair"><label className="seller-field">Pickup phone<input type="tel" value={form.phone} onChange={change('phone')} maxLength="30" /></label><label className="seller-field">ABN<input value={form.abn} onChange={change('abn')} inputMode="numeric" maxLength="20" /></label></div>
      <div className="seller-field-pair"><label className="seller-field">Payment terms (days)<input type="number" min="0" max="365" step="1" value={form.terms} onChange={change('terms')} required /></label><label className="seller-field">Account discount (%)<input type="number" min="0" max="50" step="0.01" value={form.discount} onChange={change('discount')} required /></label></div>
      <div className="seller-form-actions"><SellerButton type="submit" primary disabled={busy || refreshing || !Object.keys(data).length || !Number.isSafeInteger(discountBps) || discountBps > 5000}>{busy ? 'Saving…' : creating ? 'Create account' : 'Save account'}</SellerButton></div>
    </form>
    {!creating && <AccountPricing customer={customer} onSaved={onSaved} />}
  </section>
}

function Customers() {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(null)
  const [creating, setCreating] = useState(false)
  const [revision, setRevision] = useState(0)
  const [notice, setNotice] = useState('')
  const [phoneDetail, setPhoneDetail] = useState(false)
  const result = useResource('/customers', revision)
  const customers = result.data?.customers ?? []
  const visible = customers.filter(customer => `${customer.name} ${customer.email} ${customer.abn ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()))
  const current = selected ? customers.find(customer => customer.id === selected) : visible[0]
  const panel = useRef(null)

  function showDetail() {
    setPhoneDetail(true)
    if (window.matchMedia('(max-width: 960px)').matches) requestAnimationFrame(() => panel.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  }

  function save(message, id) {
    setNotice(message)
    setRevision(current => current + 1)
    if (id) {
      setSelected(id)
      setCreating(false)
    }
  }

  return <>
    <SellerHeading title="Customers" description="Set billing terms and case prices for each business account.">
      <SellerButton primary icon={Plus} onClick={() => { setCreating(true); showDetail() }}>New customer</SellerButton>
    </SellerHeading>
    {notice && <Notice>{notice}</Notice>}
    <div className="seller-split">
      <section className={`seller-panel${phoneDetail ? ' seller-phone-hidden' : ''}`} aria-label="Business accounts">
        <div className="seller-panel-head seller-toolbar"><SellerSearch value={query} setValue={value => { setQuery(value); setSelected(null) }} placeholder="Find a business" /><span className="seller-count seller-muted">{visible.length} accounts</span></div>
        <ResourceState resource={result}>
          {visible.length ? <div className="seller-order-list">
            {visible.map(customer => <button key={customer.id} type="button" aria-pressed={current?.id === customer.id && !creating} className={`seller-order-row${current?.id === customer.id && !creating ? ' seller-selected' : ''}`} onClick={() => { setSelected(customer.id); setCreating(false); showDetail() }}>
              <span className="seller-row-name"><strong>{customer.name}</strong><small>{billingEmail(customer)}</small></span><span className="seller-order-row-meta"><small>{customer.terms} day terms</small></span><ChevronRight size={16} aria-hidden="true" />
            </button>)}
          </div> : <Empty icon={Users} title="No matching accounts" text="Try another business name or email address." />}
        </ResourceState>
      </section>
      <div className={`seller-detail-column${phoneDetail ? '' : ' seller-phone-hidden'}`} ref={panel}>
        {creating || current ? <CustomerDetail key={creating ? 'new' : current.id} customer={current} close={() => { setCreating(false); setPhoneDetail(false); setSelected(null) }} onSaved={save} creating={creating} refreshing={result.refreshing} /> : <div className="seller-panel">
          {selected ? <div className="seller-loading" role="status">Loading account…</div> : <Empty icon={Store} title="Select a customer" />}
        </div>}
      </div>
    </div>
  </>
}

function InvoiceDetail({ invoice, onSaved, close }) {
  const [action, setAction] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [payment, setPayment] = useState('')
  const [reference, setReference] = useState('')
  const [productId, setProductId] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [reason, setReason] = useState('')
  const post = usePost()
  const cents = dollarsToCents(payment)
  const credits = invoice.credits ?? []
  const payments = invoice.payments ?? []
  const reminders = invoice.reminders ?? []
  const lines = invoice.lines ?? []
  const creditable = lines.map(line => ({ ...line, remaining: line.qty - credits.filter(credit => credit.productId === line.productId).reduce((sum, credit) => sum + credit.qty, 0) })).filter(line => line.remaining > 0)
  const creditLine = creditable.find(line => String(line.productId) === productId)
  const activity = [
    ...payments.map(entry => ({ ...entry, key: `payment-${entry.id}`, title: 'Payment received', description: entry.reference, value: aud(entry.amount) })),
    ...credits.map(entry => ({ ...entry, key: `credit-${entry.id}`, title: entry.number, description: entry.reason, value: aud(-entry.total), url: `${API}/invoices/${invoice.id}/credits/${entry.id}/pdf` })),
    ...reminders.map(entry => ({ ...entry, key: `reminder-${entry.id}`, title: 'Reminder queued', description: entry.email })),
  ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))

  async function submit(endpoint, data, message) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await post(`/invoices/${invoice.id}/${endpoint}`, data)
      setNotice(message)
      setAction('')
      setPayment('')
      setReference('')
      setProductId('')
      setQuantity('1')
      setReason('')
      onSaved()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  function choose(next) {
    setError('')
    setNotice('')
    if (next === 'payment') setPayment((invoice.balance / 100).toFixed(2))
    setAction(current => current === next ? '' : next)
  }

  return <section className="seller-panel seller-detail" aria-label={`Invoice ${invoice.number}`}>
    <div className="seller-panel-head"><div className="seller-detail-titles"><h2>{invoice.number}</h2><p>{invoice.customerName} · Issued {date(invoice.issuedAt)}</p></div>
      <div className="seller-detail-controls"><SellerLink icon={ArrowDownToLine} href={`${API}/invoices/${invoice.id}/pdf`}>PDF invoice</SellerLink><button type="button" className="seller-icon-btn seller-mobile-close" aria-label="Back to invoice list" onClick={close}><X size={18} /></button></div>
    </div>
    <div className="seller-invoice-summary"><div><span>{invoice.creditBalance > 0 ? 'Customer credit balance' : 'Outstanding balance'}</span><strong>{aud(invoice.creditBalance || invoice.balance)}</strong></div><div><span>Due {date(invoice.dueAt)}</span><Badge status={invoice.overdue && invoice.balance > 0 ? 'overdue' : invoice.status} /></div></div>
    {error && <div className="seller-detail-message"><Notice error>{error}</Notice></div>}
    {notice && <div className="seller-detail-message"><Notice>{notice}</Notice></div>}
    <div className="seller-invoice-actions">
      <SellerButton primary icon={Plus} onClick={() => choose('payment')} disabled={busy || invoice.balance <= 0} aria-expanded={action === 'payment'}>Record payment</SellerButton>
      <SellerButton icon={FileText} onClick={() => choose('credit')} disabled={busy || !creditable.length} aria-expanded={action === 'credit'}>Issue credit</SellerButton>
      <SellerButton icon={Bell} onClick={() => choose('reminder')} disabled={busy || invoice.balance <= 0} aria-expanded={action === 'reminder'}>Queue reminder</SellerButton>
    </div>
    {action === 'payment' && <form className="seller-form seller-invoice-form" onSubmit={event => { event.preventDefault(); submit('payments', { amount: cents, reference: reference.trim() }, 'Payment recorded.') }}>
      <h3>Record a payment</h3><div className="seller-field-pair"><label className="seller-field">Amount (AUD)<input value={payment} onChange={event => setPayment(event.target.value)} inputMode="decimal" required /></label><label className="seller-field">Payment reference<input value={reference} onChange={event => setReference(event.target.value)} required /></label></div>
      <div className="seller-form-actions"><SellerButton type="submit" primary disabled={busy || !Number.isSafeInteger(cents) || cents <= 0 || cents > invoice.balance || !reference.trim()}>{busy ? 'Recording…' : 'Save payment'}</SellerButton><SellerButton onClick={() => setAction('')}>Cancel</SellerButton></div>
    </form>}
    {action === 'credit' && <form className="seller-form seller-invoice-form" onSubmit={event => { event.preventDefault(); submit('credits', { productId: creditLine.productId, qty: Number(quantity), reason: reason.trim() }, 'Credit note issued.') }}>
      <h3>Issue a credit note</h3><div className="seller-field-pair">
        <label className="seller-field">Invoice item<select value={productId} onChange={event => { setProductId(event.target.value); setQuantity('1') }} required><option value="">Choose a product</option>{creditable.map(line => <option key={line.productId} value={line.productId}>{line.name} · {line.remaining} remaining</option>)}</select></label>
        <label className="seller-field">Cases to credit<input type="number" min="1" max={creditLine?.remaining ?? 1} step="1" value={quantity} onChange={event => setQuantity(event.target.value)} required /></label>
      </div>
      <label className="seller-field">Reason<input value={reason} onChange={event => setReason(event.target.value)} required /></label>
      <div className="seller-form-actions"><SellerButton type="submit" primary disabled={busy || !creditLine || !reason.trim() || Number(quantity) < 1 || Number(quantity) > (creditLine?.remaining ?? 0)}>{busy ? 'Issuing…' : 'Create credit note'}</SellerButton><SellerButton onClick={() => setAction('')}>Cancel</SellerButton></div>
    </form>}
    {action === 'reminder' && <div className="seller-form seller-invoice-form"><h3>Queue a payment reminder</h3><p>The reminder appears in the invoice activity. The demo saves it to a local outbox.</p><div className="seller-form-actions"><SellerButton primary disabled={busy} onClick={() => submit('reminders', {}, 'Reminder queued in the local outbox.')}>{busy ? 'Queuing…' : 'Queue reminder'}</SellerButton><SellerButton onClick={() => setAction('')}>Cancel</SellerButton></div></div>}
    <div className="seller-invoice-lines">
      <div className="seller-invoice-section-title"><h3>Supplied items</h3><span>{lines.length} lines</span></div>
      <div className="seller-table-scroll"><table className="seller-table seller-invoice-lines-table"><thead><tr><th>Product</th><th>Cases</th><th>GST</th><th>Ex GST</th></tr></thead><tbody>{lines.map(line => <tr key={line.productId}>
        <td><div className="seller-row-name"><strong>{line.name}</strong><small>{line.pack} · {line.sku}</small></div></td><td>{line.qty}</td><td>{line.taxable ? aud(line.gst) : 'GST-free'}</td><td>{aud(line.lineTotal)}</td>
      </tr>)}</tbody></table></div>
      <dl className="seller-invoice-totals">
        <div><dt>Subtotal</dt><dd>{aud(invoice.subtotal)}</dd></div><div><dt>GST</dt><dd>{aud(invoice.gst)}</dd></div><div><dt>Invoice total</dt><dd>{aud(invoice.total)}</dd></div>
        {invoice.paid > 0 && <div><dt>Payments</dt><dd>{aud(-invoice.paid)}</dd></div>}{invoice.credited > 0 && <div><dt>Credits</dt><dd>{aud(-invoice.credited)}</dd></div>}
      </dl>
    </div>
    <div className="seller-invoice-activity">
      <div className="seller-invoice-section-title"><h3>Activity</h3><Clock3 size={16} aria-hidden="true" /></div>
      {activity.length ? <ul className="seller-activity-list">{activity.map(entry => <li key={entry.key}>
        <span className="seller-row-name"><strong>{entry.title}</strong><small>{date(entry.createdAt)}{entry.description ? ` · ${entry.description}` : ''}</small></span>
        {entry.value && <strong>{entry.value}</strong>}{entry.url && <a className="seller-icon-btn" aria-label={`Download ${entry.title}`} href={entry.url}><ArrowDownToLine size={17} /></a>}
      </li>)}</ul> : <p className="seller-muted">Payments, credits and reminders will appear here.</p>}
    </div>
  </section>
}

function Invoices({ focusInvoice, status }) {
  const [filter, setFilter] = useState(['open', 'overdue'].includes(status) ? status : 'all')
  const [selected, setSelected] = useState(focusInvoice || null)
  const [revision, setRevision] = useState(0)
  const [phoneDetail, setPhoneDetail] = useState(Boolean(focusInvoice))
  const result = useResource('/invoices', revision)
  const invoices = result.data?.invoices ?? []
  const visible = invoices.filter(invoice => ({
    all: true, open: invoice.balance > 0, overdue: invoice.overdue, settled: invoice.balance === 0
  })[filter]).sort((a, b) => filter === 'overdue' ? a.dueAt.localeCompare(b.dueAt) : b.issuedAt.localeCompare(a.issuedAt))
  const currentId = visible.some(invoice => invoice.id === selected) ? selected : visible[0]?.id
  const detail = useResource(currentId ? `/invoices/${currentId}` : null, revision)
  const invoice = detail.data?.invoice
  const panel = useRef(null)

  function choose(invoiceId) {
    setSelected(invoiceId)
    setPhoneDetail(true)
    if (window.matchMedia('(max-width: 960px)').matches) requestAnimationFrame(() => panel.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  }

  return <>
    <SellerHeading title="Invoices" description="Track accounts receivable, credit notes and payment history.">
      <SellerLink href={`${API}/accounting.csv`} icon={ArrowDownToLine}>Accounting CSV</SellerLink>
    </SellerHeading>
    <Metrics metrics={[
      { label: 'Outstanding balance', value: aud(invoices.reduce((sum, current) => sum + current.balance, 0)), icon: FileText },
      { label: 'Overdue balance', value: aud(invoices.filter(current => current.overdue).reduce((sum, current) => sum + current.balance, 0)), icon: Clock3 },
      { label: 'Open invoices', value: invoices.filter(current => current.balance > 0).length, icon: ListChecks },
    ]} />
    <div className="seller-split">
      <section className={`seller-panel${phoneDetail ? ' seller-phone-hidden' : ''}`} aria-label="Invoice list">
        <div className="seller-panel-head"><div><h2>Tax invoices</h2><p>{invoices.length} {invoices.length === 1 ? 'invoice' : 'invoices'}</p></div></div>
        <Filters value={filter} options={[[ 'all', 'All invoices' ], [ 'open', 'Outstanding' ], [ 'overdue', 'Overdue' ], [ 'settled', 'Settled' ]]} onChange={setFilter} />
        <ResourceState resource={result}>
          {visible.length ? <div className="seller-order-list">{visible.map(entry => <button key={entry.id} type="button" aria-pressed={currentId === entry.id} onClick={() => choose(entry.id)} className={`seller-order-row${currentId === entry.id ? ' seller-selected' : ''}`}>
            <span className="seller-row-name"><strong>{entry.customerName}</strong><small>{entry.number} · {date(entry.issuedAt)}</small></span>
            <span className="seller-order-row-meta"><strong>{aud(entry.balance)}</strong><Badge status={entry.overdue && entry.balance > 0 ? 'overdue' : entry.status} /></span><ChevronRight size={16} aria-hidden="true" />
          </button>)}</div> : <Empty icon={FileText} title="No invoices here" text="An invoice is created when an order is confirmed." />}
        </ResourceState>
      </section>
      <div className={`seller-detail-column${phoneDetail ? '' : ' seller-phone-hidden'}`} ref={panel}>
        <ResourceState resource={detail}>
          {invoice ? <InvoiceDetail key={invoice.id} invoice={invoice} onSaved={() => setRevision(current => current + 1)} close={() => setPhoneDetail(false)} /> : <div className="seller-panel"><Empty icon={FileText} title="Select an invoice" /></div>}
        </ResourceState>
      </div>
    </div>
  </>
}

function AdminOverview() {
  const [revision, setRevision] = useState(0)
  const resource = useResource('/overview', revision)
  return <OperationsDashboard resource={resource} retry={() => setRevision(current => current + 1)} />
}

function AdminTax() {
  const [period, setPeriod] = useState('')
  const [revision, setRevision] = useState(0)
  const resource = useResource(`/tax-report${period}`, revision)
  return <TaxWorkspace resource={resource} retry={() => setRevision(current => current + 1)}
    apply={(from, to) => setPeriod('?' + new URLSearchParams({ from, to }))} reset={() => setPeriod('')} />
}

export default function Seller({ view = 'overview', search = '', navigate }) {
  const params = new URLSearchParams(search)
  const id = Number(params.get('id')) || null
  const status = params.get('status')
  const go = (next, invoiceId) => navigate(invoiceId ? `${next}?id=${invoiceId}` : next)

  return <div className="seller-workspace" id="seller-workspace">
    {view === 'overview' && <AdminOverview />}
    {view === 'orders' && <Orders key={search} navigate={go} focusOrder={id} status={status} />}
    {view === 'inventory' && <Inventory key={search} initialFilter={params.get('filter')} initialId={params.get('id')} origin={params.get('order')} />}
    {view === 'catalogue' && <Catalogue key={search} initialStock={params.get('stock')} />}
    {view === 'customers' && <Customers />}
    {view === 'invoices' && <Invoices key={search} focusInvoice={id} status={status} />}
    {view === 'tax' && <AdminTax />}
  </div>
}
