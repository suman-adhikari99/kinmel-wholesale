import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle, Check, ChevronDown, Minus, Package, Plus,
  ReceiptText, Search, ShoppingBag, X
} from 'lucide-react';
import { maxDraftCases, money } from './buyer-api.js';

const tiles = ['tilda', 'everest', 'wai-wai', 'trs', 'aashirvaad', 'maggi', 'pickle', 'mustard-oil', 'masoor'];
export function ProductPhoto({ image, seller = false }) {
  const tile = tiles.indexOf(image);
  const uploaded = image?.startsWith('/api/product-images/');
  const source = seller && uploaded ? image.replace('/api/', '/api/seller/') : image;
  return <div aria-hidden="true" className={`product-photo ${tile >= 0 ? 'photo-image' : ''}`}
    style={tile >= 0 ? { '--tile-x': `${tile % 3 * 50}%`, '--tile-y': `${Math.floor(tile / 3) * 50}%` } : undefined}>
    {uploaded ? <img src={source} alt="" loading="lazy" /> : tile < 0 && <Package size={29} strokeWidth={1.2} />}
  </div>;
}

export function Quantity({ value, max, onChange, name, sku, removable = false, orderEntry = false }) {
  const [editing, setEditing] = useState(null);
  const label = sku ? `${name} · ${sku}` : name;
  const limit = Math.min(max ?? maxDraftCases, maxDraftCases);
  const blocked = value >= limit;
  function commit(text) {
    setEditing(null);
    if (!/^\d+$/.test(text ?? '')) return;
    const quantity = Math.min(Number(text), limit);
    if (quantity !== value) onChange(quantity);
  }
  return <div className={`quantity${orderEntry ? ' order-quantity' : ''}`}>
    {(value > 0 || orderEntry) && <>
      <button className="step" type="button" disabled={value === 0} onClick={() => onChange(value - 1)}
        aria-label={`Remove one case of ${label}`}><Minus size={14} /></button>
      <input className="quantity-input" type="text" inputMode="numeric" maxLength={String(maxDraftCases).length}
        style={{ '--case-width': `${String(editing ?? value).length + 1}ch` }}
        aria-label={`Cases of ${label}`} value={editing ?? value} disabled={orderEntry && limit === 0 && value === 0}
        onFocus={event => event.target.select()}
        onChange={event => setEditing(event.target.value)}
        onBlur={event => commit(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') {
            event.currentTarget.value = value;
            event.currentTarget.blur();
            event.stopPropagation();
          }
        }} />
    </>}
    {value === 0 && !removable && !orderEntry ?
      <button className="add-product" type="button" disabled={blocked} onClick={() => onChange(1)} aria-label={`Add one case of ${label}`}><Plus size={19} strokeWidth={2} /></button>
      : <button className="step" type="button" disabled={blocked} onClick={() => onChange(value + 1)}
        aria-label={`Add one case of ${label}`}><Plus size={15} /></button>}
  </div>;
}

export function ProductCard({ product, value, onChange, list }) {
  const tier = [...(product.tiers || [])].reverse().find(level => value >= level.min);
  const futureTier = (product.tiers || []).find(level => value < level.min);
  const price = <div>
    <div className="product-price">{money(tier?.price ?? product.price)} <span>/ case</span></div>
    <div className={`product-promo ${!product.stock ? 'text-danger' : ''}`}>
      {!product.stock ? 'Out of stock' : product.stock < 8 ? `Only ${product.stock} cases left` :
        futureTier ? `${money(futureTier.price)} at ${futureTier.min}+` : tier ? 'Volume price applied' : 'In stock'}
    </div>
  </div>;
  const quantity = <Quantity name={product.name} sku={product.sku} max={product.stock} value={value} onChange={onChange} orderEntry={list} />;
  if (list) return <article className="product-card product-row" data-selected={value > 0 || undefined}>
    <div className="order-product">
      <ProductPhoto image={product.image} />
      <div className="order-product-name">
        <h3>{product.name}</h3>
        <p className="order-product-meta"><span>{product.brand}</span><span>{product.sku}</span></p>
        <span className="order-pack-mobile">{product.pack}</span>
      </div>
    </div>
    <div className="order-pack">{product.pack}</div>
    <div className="order-price">{price}</div>
    {quantity}
  </article>;
  return <article className="product-card">
    <ProductPhoto image={product.image} />
    <div className="product-card-body">
      <div className="product-brand">{product.brand}</div>
      <h3>{product.name}</h3>
      <div className="product-pack">{product.pack}<span className="pack-separator">·</span>{product.sku}</div>
      <div className="product-card-footer">
        {price}
        {quantity}
      </div>
    </div>
  </article>;
}

export function SearchBox({ inputRef, search, setSearch, onCommit, onCategory, products, categories, pending, onFocus }) {
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(-1);
  const options = [
    ...products.map(product => ({ id: product.id, product })),
    ...categories.map(category => ({ id: `category-${category.name}`, category }))
  ];
  const visible = open && search.trim().length >= 2 && (pending || options.length > 0);
  const active = visible && options[cursor] ? cursor : -1;
  const optionId = index => `buyer-search-option-${index}`;
  const listRef = useRef(null);

  useEffect(() => {
    if (active >= 0) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  function choose(option) {
    if (option?.category) onCategory(option.category.name);
    else onCommit(option?.product?.sku ?? search);
    setOpen(false);
    setCursor(-1);
  }

  function onKeyDown(event) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
      setCursor(-1);
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      choose(options[active]);
    }
    if (options.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      setOpen(true);
      if (active < 0) setCursor(event.key === 'ArrowDown' ? 0 : options.length - 1);
      else setCursor((active + (event.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length);
    }
  }

  return <div className="top-search" role="search">
    <Search size={18} strokeWidth={1.8} aria-hidden="true" />
    <input role="combobox" aria-label="Search products by name, brand or SKU" aria-expanded={visible} aria-autocomplete="list"
      aria-controls={visible ? 'buyer-search-options' : undefined} aria-activedescendant={active >= 0 ? optionId(active) : undefined}
      placeholder="Search products, brands or SKU…" ref={inputRef} value={search} autoComplete="off" maxLength={120}
      onFocus={() => { setCursor(-1); setOpen(true); onFocus?.(); }} onBlur={() => setOpen(false)} onKeyDown={onKeyDown}
      onChange={event => { setCursor(-1); setOpen(true); setSearch(event.target.value); }} />
    {search ? <button type="button" className="search-clear" aria-label="Clear search" onClick={() => { setCursor(-1); onCommit(''); inputRef.current?.focus(); }}><X size={17} /></button> : <kbd>/</kbd>}
    {visible && <div className="search-suggestions">
      {pending && <p className="search-suggestion-status" role="status">Finding products…</p>}
      <ul ref={listRef} id="buyer-search-options" role="listbox" aria-label="Product and category suggestions" aria-busy={pending}>
        {options.map(({ id, product, category }, index) => <li id={optionId(index)} key={id} role="option" aria-selected={active === index}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(options[index])}>
          {product ? <>
            <ProductPhoto image={product.image} />
            <div className="suggestion-identity"><strong>{product.brand} {product.name}</strong><small>{product.pack} · {product.sku}</small></div>
            <div className="suggestion-price">{money(product.price)}<small>{product.stock ? 'per case' : 'Out of stock'}</small></div>
          </> : <>
            <div className="suggestion-category-icon"><Package size={19} /></div>
            <div className="suggestion-identity"><strong>{category.name}</strong><small>Browse category</small></div>
          </>}
        </li>)}
      </ul>
    </div>}
  </div>;
}

export function SortSelect({ value, setValue }) {
  return <label className="sort-select"><span className="sr-only">Sort products</span><select value={value} onChange={event => setValue(event.target.value)}>
    <option value="relevance">Recommended</option>
    <option value="name">Name A–Z</option>
    <option value="price-asc">Price low to high</option>
    <option value="price-desc">Price high to low</option>
  </select><ChevronDown size={14} /></label>;
}

export function EmptyState({ icon: Icon = ShoppingBag, title, text, action, onClick }) {
  return <div className="empty-state"><div className="empty-icon"><Icon size={23} strokeWidth={1.6} /></div><h3>{title}</h3><p>{text}</p>
    {action && <button type="button" className="button secondary" onClick={onClick}>{action}</button>}
  </div>;
}

export function Alert({ children, tone = 'error' }) {
  const Icon = tone === 'good' ? Check : AlertCircle;
  return <div className={`alert ${tone}`} role={tone === 'error' ? 'alert' : 'status'}><Icon size={17} /> <span>{children}</span></div>;
}

export function Dialog({ heading, children, onClose, className = '', busy }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  return <dialog ref={ref} className={`modal ${className}`} aria-labelledby="dialog-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
    onClick={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <div className="modal-inner">
      <div className="modal-head"><h2 id="dialog-title">{heading}</h2><button type="button" className="icon-button" disabled={busy} aria-label="Close dialog" onClick={onClose}><X size={20} /></button></div>
      {children}
    </div>
  </dialog>;
}

export function Status({ value }) {
  const labels = {
    submitted: 'Submitted', invoiced: 'Invoiced', ready: 'Ready for pickup', collected: 'Collected', paid: 'Paid', partially_paid: 'Part paid',
    unpaid: 'Unpaid', overdue: 'Overdue', credited: 'Credited', cancelled: 'Cancelled', closed: 'Unfilled'
  };
  return <span className={`status-label status-${value}`}>{labels[value] || String(value || 'Open').replaceAll('_', ' ')}</span>;
}

export function BuyerInvoiceLink({ href, children = 'Download PDF' }) {
  return <a className="button secondary small" href={href} target="_blank" rel="noopener"><ReceiptText size={16} />{children}</a>;
}

