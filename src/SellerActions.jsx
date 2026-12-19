import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ImagePlus, Mail, MessageCircle, Phone, Plus } from 'lucide-react'
import { Dialog } from './buyer-components.jsx'

const errors = message => message && <p className="seller-action-error" role="alert">{message}</p>

function whatsappNumber(phone) {
  const digits = phone?.replace(/\D/g, '') ?? ''
  if (/^0[23478]\d{8}$/.test(digits)) return '61' + digits.slice(1)
  const international = digits.startsWith('00') ? digits.slice(2) : digits
  return (phone?.trim().startsWith('+') || digits.startsWith('00') || /^61[23478]\d{8}$/.test(digits))
    && /^[1-9]\d{7,14}$/.test(international) ? international : ''
}

export const readyForPickup = order => order.status === 'invoiced' && Boolean(order.fulfilledAt) && !order.collectedAt

function pickupMessage(order, name) {
  const supplied = order.lines.reduce((sum, line) => sum + (line.suppliedQty ?? 0), 0)
  const shortPick = order.lines.some(line => line.suppliedQty < line.qty)
  const detail = shortPick ? ' Some quantities changed during picking. Your invoice shows the supplied items.' : ''
  return `Hi ${name},\n\nYour order ${order.number} is ready for warehouse pickup. We have ${supplied} ${supplied === 1 ? 'case' : 'cases'} ready for collection.${detail}\n\nPlease quote ${order.number} when you arrive.\n\nKinmel Bazaar Wholesale`
}

export function contactLinks(order, reason = readyForPickup(order) ? 'ready' : 'question') {
  const { name, email, phone } = order.contact
  const subject = reason === 'ready' ? `Ready for pickup · ${order.number}` : `Kinmel Bazaar pickup ${order.number}`
  const message = {
    question: `Hi ${name},\n\nCould you please contact us about pickup order ${order.number}?\n\nKinmel Bazaar Wholesale`,
    shortage: `Hi ${name},\n\nWe need to discuss availability of an item in pickup order ${order.number}. Please contact us before coming to collect.\n\nKinmel Bazaar Wholesale`
  }
  const body = reason === 'ready' ? pickupMessage(order, name) : message[reason]
  const number = whatsappNumber(phone)
  return {
    message: body, call: phone ? `tel:${phone.replace(/[^\d+]/g, '')}` : '',
    whatsapp: number ? `https://wa.me/${number}?text=${encodeURIComponent(body)}` : '',
    email: email ? `mailto:${encodeURIComponent(email).replace('%40', '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` : ''
  }
}

export function OrderContact({ order, close, request, onSaved }) {
  const { name, email, phone } = order.contact
  const ready = readyForPickup(order)
  const [reason, setReason] = useState(ready ? 'ready' : 'question')
  const [editing, setEditing] = useState(!email && !phone)
  const [edits, setEdits] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const links = contactLinks(order, reason === 'ready' && !ready ? 'question' : reason)

  function change(event) {
    const { name, value } = event.target
    setEdits(current => ({ ...current, [name]: value }))
  }

  async function save(event) {
    event.preventDefault()
    if (busy) return
    const nextEmail = (edits.email ?? email ?? '').trim()
    const nextPhone = (edits.phone ?? phone ?? '').trim()
    const data = {
      ...(nextEmail !== (email ?? '') ? { email: nextEmail } : {}),
      ...(nextPhone !== (phone ?? '') ? { phone: nextPhone } : {})
    }
    if (!Object.keys(data).length) { close(); return }
    setBusy(true)
    setError('')
    try {
      await request(`/customers/${encodeURIComponent(order.customerId)}`, { method: 'PATCH', data })
      onSaved()
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }

  return <Dialog heading="Contact customer" className="seller-action-modal" onClose={close} busy={busy}>
    <p className="modal-copy">{name} · {order.number}</p>
    {editing ? <form className="seller-contact-edit" onSubmit={save}>
      {errors(error)}
      <label className="seller-modal-field">Pickup phone<input name="phone" type="tel" value={edits.phone ?? phone ?? ''} onChange={change} maxLength={30} disabled={busy} autoFocus /></label>
      <label className="seller-modal-field">Billing email<input name="email" type="email" value={edits.email ?? email ?? ''} onChange={change} maxLength={160} disabled={busy} /></label>
      <p className="modal-copy">These details are saved to the customer account.</p>
      <div className="modal-actions">
        {(email || phone) && <button type="button" className="button secondary" disabled={busy} onClick={() => { setEdits({}); setError(''); setEditing(false) }}>Cancel edit</button>}
        <button type="submit" className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save contact details'}</button>
      </div>
    </form> : <>
    <div className="seller-contact-options">
      {links.call && <a className="button secondary" href={links.call}><Phone size={17} /> Call {phone}</a>}
      {email && <span>{email}</span>}
    </div>
    {(links.email || links.whatsapp) && <>
      <label className="seller-modal-field">Message topic<select value={reason === 'ready' && !ready ? 'question' : reason} onChange={event => setReason(event.target.value)}>
        <option value="question">Pickup question</option><option value="shortage">Stock shortage</option>
        {ready && <option value="ready">Ready for pickup</option>}
      </select></label>
      <p className="seller-contact-preview">{links.message}</p>
      <p className="modal-copy">Your message opens as a draft for you to review and send.</p>
    </>}
    <div className="modal-actions">
      <button className="button secondary" type="button" onClick={() => setEditing(true)}>
        {phone ? (email ? 'Edit contact' : 'Add email') : 'Add phone'}
      </button>
      {links.email && <a className={`button ${links.whatsapp ? 'secondary' : 'primary'}`} href={links.email}><Mail size={17} /> Open email draft</a>}
      {links.whatsapp && <a className="button primary" href={links.whatsapp} target="_blank" rel="noopener noreferrer"><MessageCircle size={17} /> Open WhatsApp draft</a>}
    </div>
    </>}
  </Dialog>
}

export function AddOrderLine({ order, request, post, close, onSaved, money }) {
  const [query, setQuery] = useState('')
  const [result, setResult] = useState({ query: '', products: [], error: '' })
  const [product, setProduct] = useState(null)
  const [qty, setQty] = useState('1')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const term = query.trim()
  const awaiting = term.length >= 2 && !product && result.query !== term
  const current = result.query === term && term.length >= 2
  const existing = new Set(order.lines.map(line => line.productId))
  const price = product?.tiers.findLast(tier => Number(qty) >= tier.min)?.price ?? product?.price

  useEffect(() => {
    if (term.length < 2 || product) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      request(`/orders/${order.id}/products?q=${encodeURIComponent(term)}`, { signal: controller.signal })
        .then(({ products }) => { if (!controller.signal.aborted) setResult({ query: term, products, error: '' }) })
        .catch(err => { if (!controller.signal.aborted) setResult({ query: term, products: [], error: err.message }) })
    }, 170)
    return () => { clearTimeout(timer); controller.abort() }
  }, [term, product, order.id, request])

  async function submit(event) {
    event.preventDefault()
    if (!product || busy) return
    setBusy(true)
    setError('')
    try {
      const { order: updated } = await post(`/orders/${order.id}/items`, { productId: product.id, qty: Number(qty), unitPrice: price })
      onSaved(updated)
    } catch (err) {
      setError(err.message)
      setResult({ query: '', products: [], error: '' })
      setProduct(null)
    } finally { setBusy(false) }
  }

  return <Dialog heading="Add requested item" className="seller-action-modal" onClose={close} busy={busy}>
    <form onSubmit={submit}>
      <p className="modal-copy">Add a SKU requested by the customer. Current trade pricing applies to the new line.</p>
      {errors(error || (current && result.error))}
      <label className="seller-modal-field">Find an in-stock product<input autoFocus value={query} maxLength={120} disabled={busy}
        placeholder="Product name or SKU" onChange={event => { setQuery(event.target.value); setProduct(null); setError('') }} /></label>
      {awaiting && <p className="modal-copy" role="status">Finding products…</p>}
      {!product && current && !result.error && (result.products.length ? <ul className="seller-add-line-list">
        {result.products.map(item => <li key={item.id}><button type="button" disabled={existing.has(item.id)} onClick={() => { setProduct(item); setQty('1'); setError('') }}>
          <span><strong>{item.brand} {item.name}</strong><small>{item.sku} · {item.pack}</small></span>
          <span>{existing.has(item.id) ? 'On order' : `${item.stock} available`}</span>
        </button></li>)}
      </ul> : <p className="modal-copy">No in-stock matches.</p>)}
      {product && <div className="seller-order-line-choice">
        <div><strong>{product.brand} {product.name}</strong><p>{product.sku} · {product.pack} · {product.stock} cases available</p></div>
        <label className="seller-modal-field">Cases to add<input type="number" min="1" max={product.stock} required value={qty}
          onChange={event => setQty(event.target.value)} disabled={busy} /></label>
        <div><strong>{money(price)} / case ex GST</strong><p>{product.taxable ? 'GST applies' : 'GST-free'}</p></div>
      </div>}
      <div className="modal-actions"><button type="button" className="button secondary" disabled={busy} onClick={close}>Cancel</button>
        <button type="submit" className="button primary" disabled={!product || busy}><Plus size={17} />{busy ? 'Adding…' : 'Add to order'}</button></div>
    </form>
  </Dialog>
}

async function preparePhoto(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Choose a JPEG, PNG or WebP photo.')
  if (file.size > 15_000_000) throw new Error('Choose a photo under 15 MB.')
  const source = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = source
    await image.decode().catch(() => { throw new Error('This photo could not be opened. Choose another image.') })
    const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d', { alpha: false })
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const jpeg = canvas.toDataURL('image/jpeg', 0.82)
    if (!jpeg.startsWith('data:image/jpeg;base64,') || jpeg.length > 1_666_666) throw new Error('Choose a smaller product photo.')
    return jpeg
  } finally { URL.revokeObjectURL(source) }
}

export function CreateProduct({ categories, create, close, onSaved, toCents }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [photo, setPhoto] = useState('')
  const [processing, setProcessing] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const photoChoice = useRef(0)

  async function choosePhoto(event) {
    const field = event.currentTarget
    const [file] = field.files
    const choice = ++photoChoice.current
    setPhotoError('')
    setPhoto('')
    setProcessing(Boolean(file))
    if (!file) return
    try {
      const prepared = await preparePhoto(file)
      if (choice === photoChoice.current) setPhoto(prepared)
    } catch (err) {
      if (choice === photoChoice.current) {
        field.value = ''
        setPhotoError(err.message)
      }
    } finally {
      if (choice === photoChoice.current) setProcessing(false)
    }
  }

  async function submit(event) {
    event.preventDefault()
    if (busy || !photo || processing) return
    const draft = Object.fromEntries(new FormData(event.currentTarget))
    delete draft.image
    const price = toCents(draft.price)
    if (!Number.isSafeInteger(price)) { setError('Enter a case price with up to two decimal places.'); return }
    setBusy(true)
    setError('')
    try {
      const { product } = await create('/products', {
        ...draft, photo: photo.split(',')[1], price, units: Number(draft.units), stock: Number(draft.stock), taxable: draft.taxable === 'taxable', active: draft.active === 'active'
      })
      onSaved(product)
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }
  return <Dialog heading="Add product" className="seller-action-modal seller-new-product" onClose={close} busy={busy}>
    <form onSubmit={submit}>
      <p className="modal-copy">Create a sellable case with its own SKU. Keep it hidden while you review the details.</p>
      {errors(error)}
      <div className="seller-photo-field">
        {photo ? <img src={photo} alt="Selected product photo" /> : <span className="seller-photo-placeholder"><ImagePlus size={23} aria-hidden="true" /></span>}
        <label className="seller-modal-field">Product photo <input name="image" type="file" accept="image/jpeg,image/png,image/webp"
          required disabled={busy} onChange={choosePhoto} aria-describedby="product-photo-help" />
          <span id="product-photo-help">{processing ? 'Preparing photo…' : 'Required · JPEG, PNG or WebP · up to 15 MB'}</span>
        </label>
      </div>
      {errors(photoError)}
      <fieldset disabled={busy}><legend>Product details</legend>
        <label className="seller-modal-field seller-wide">Product name<input name="name" required maxLength={100} autoFocus /></label>
        <label className="seller-modal-field">Brand<input name="brand" required maxLength={70} /></label>
        <label className="seller-modal-field">SKU<input name="sku" required maxLength={40} autoCapitalize="characters" /></label>
        <label className="seller-modal-field seller-wide">Category<select name="category" required defaultValue=""><option value="" disabled>Choose a category</option>
          {categories.map(name => <option key={name}>{name}</option>)}
        </select></label>
        <label className="seller-modal-field">Unit size<input name="size" required maxLength={45} placeholder="e.g. 1 kg" /></label>
        <label className="seller-modal-field">Units per case<input name="units" required type="number" min="1" max="10000" defaultValue="1" /></label>
        <label className="seller-modal-field seller-wide">Alternative search names<input name="aliases" maxLength={160} placeholder="e.g. masoor, red lentils" /></label>
      </fieldset>
      <fieldset disabled={busy}><legend>Price, stock and visibility</legend>
        <label className="seller-modal-field">Case price ex GST<input name="price" inputMode="decimal" required placeholder="0.00" /></label>
        <label className="seller-modal-field">GST treatment<select name="taxable" required defaultValue=""><option value="" disabled>Choose GST</option>
          <option value="free">GST-free</option><option value="taxable">Taxable</option></select></label>
        <label className="seller-modal-field">Opening cases<input name="stock" type="number" required min="0" max="100000" defaultValue="0" /></label>
        <label className="seller-modal-field">Picking location<input name="location" maxLength={32} placeholder="Optional" /></label>
        <label className="seller-modal-field seller-wide">Buyer visibility<select name="active" defaultValue="hidden"><option value="hidden">Hidden</option><option value="active">Publish to buyers</option></select></label>
      </fieldset>
      <div className="modal-actions"><button type="button" className="button secondary" disabled={busy} onClick={close}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy || processing || !photo || !categories.length}>{busy ? 'Saving…' : 'Save product'}<ArrowRight size={17} /></button></div>
    </form>
  </Dialog>
}
