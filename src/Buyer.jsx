import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, ClipboardPaste, Grid2X2, History, LayoutList, MapPin, Search, ShoppingBag, X
} from 'lucide-react';
import { api, maxDraftProducts, money, signature } from './buyer-api.js';
import { Alert, Dialog, EmptyState, ProductCard, SearchBox, SortSelect } from './buyer-components.jsx';
import { Cart, Checkout, Exceptions, Invoices, Lists, OrderHistory, Success } from './buyer-views.jsx';
import { CategoryDirectory, QuickOrder } from './CatalogueTools.jsx';
import { useOverlayFocus } from './use-overlay-focus.js';
import { whatsappDraft } from './whatsapp.js';

const initialCategories = ['Rice & Grains', 'Lentils & Pulses', 'Spices & Masala', 'Flour & Atta', 'Noodles & Snacks', 'Oils & Ghee'];
const draftKey = 'mandi.pendingDraft.himalayan';
const orderKey = 'mandi.checkout.himalayan';
const fullDraft = `Your current order can contain up to ${maxDraftProducts} products. Remove one before adding another.`;
let draftWrites = Promise.resolve();
let latestDraftWrite;
const limit = 18;

function savedLocal(key) {
  try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; }
}

function saveLocal(key, value) {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value));
  } catch { /* The API remains the source of truth when browser storage is unavailable. */ }
}

function quoteItems(lines, signal) {
  return api('/quote', { method: 'POST', body: { lines }, signal });
}

function quoteSignature(quote) {
  return (quote?.lines || []).map(line => `${line.productId}:${line.qty}:${line.unitPrice}`).sort().join('|');
}

function Catalogue({
  products, total, categories, categoryMatches, brands, brand, setBrand, inStock, setInStock, clearFilters,
  page, setPage, category, setCategory, search, sort, setSort, layout, setLayout, frequent, setFrequent,
  quantities, setQuantity, loading, error, onRetry, onPaste, draftReady, searchBox
}) {
  const formatCount = total.toLocaleString('en-AU');
  const pages = Math.ceil(total / limit);
  const filtered = Boolean(category || brand || inStock);
  const isBrowse = !search && !frequent && !filtered;
  const availableBrands = brand && !brands.some(option => option.name === brand) ? [...brands, { name: brand, count: 0 }] : brands;
  const matchedCategories = new Set(categoryMatches.map(entry => entry.name));
  return <div className="catalogue">
    <section className="products-section" aria-label="Product catalogue">
      {frequent && <button type="button" className="back-link" onClick={() => setFrequent(false)}><ArrowLeft size={16} /> Back to catalogue</button>}
      <div className="catalogue-heading">
        <div><h1>{frequent ? 'Frequently purchased' : search ? 'Search results' : category || 'Wholesale order'}</h1>
          <p aria-live="polite">{loading && !total ? 'Loading products…' : `${formatCount} ${total === 1 ? 'product' : 'products'}${search ? ` matching “${search}”` : ' · Prices ex GST'}`}</p></div>
        {isBrowse && <span className="order-collection"><MapPin size={15} aria-hidden="true" /> Warehouse pickup</span>}
      </div>
      <div className="order-search-line">{searchBox}
        {!frequent && <button className="button secondary small order-frequent" type="button" onClick={() => setFrequent(true)}><History size={16} aria-hidden="true" /> Frequent items</button>}
        {!frequent && <button type="button" className="button secondary small paste-skus" disabled={!draftReady} onClick={onPaste}><ClipboardPaste size={16} aria-hidden="true" /> Paste SKUs</button>}
      </div>
      {!frequent && <>
        <div className="category-wrap"><div className="category-bar" aria-label="Filter by product category" tabIndex="0">
          <a className="category-link" href="#/buyer/categories" onClick={() => window.scrollTo(0, 0)}><Grid2X2 size={14} /> Browse categories</a>
          <button type="button" aria-pressed={!category} onClick={() => setCategory('')}>All products</button>
          {categories.filter(name => !search || !matchedCategories.size || matchedCategories.has(name) || category === name)
            .map(name => <button type="button" key={name} aria-pressed={category === name} onClick={() => setCategory(name)}>{name}</button>)}
        </div></div>
        <div className="catalogue-refinements">
          <label className="sort-select facet-select"><span className="sr-only">Filter by brand</span>
            <select value={brand} onChange={event => setBrand(event.target.value)}>
              <option value="">All brands</option>
              {availableBrands.map(option => <option key={option.name} value={option.name}>{option.name} ({option.count})</option>)}
            </select><ChevronDown size={14} />
          </label>
          <label className="stock-filter"><input type="checkbox" checked={inStock} onChange={event => setInStock(event.target.checked)} /> In stock only</label>
          {filtered && <button type="button" className="button plain small clear-facets" aria-label="Clear filters" onClick={clearFilters}>Clear<span> filters</span></button>}
          <div className="catalogue-tools">
            <SortSelect value={sort} setValue={setSort} />
            <div className="view-options" aria-label="Catalogue layout">
              <button type="button" aria-label="List view" aria-pressed={layout === 'list'} onClick={() => setLayout('list')}><LayoutList size={18} /></button>
              <button type="button" aria-label="Grid view" aria-pressed={layout === 'grid'} onClick={() => setLayout('grid')}><Grid2X2 size={17} /></button>
            </div>
          </div>
        </div>
      </>}
      {error ? <EmptyState icon={Search} title="Catalogue unavailable" text={error} action="Try again" onClick={onRetry} /> :
        !products.length && !loading ? <EmptyState icon={frequent ? History : Search} title={frequent ? 'No frequent products yet' : 'No matching products'}
          text={frequent ? 'Products from past orders will appear here.' : 'Try a brand, SKU, alternative name or pack size.'}
          action={filtered ? 'Search all products' : undefined} onClick={clearFilters} /> :
          <div className={`product-grid ${layout === 'list' ? 'rows' : ''}`} aria-busy={loading}>
            {layout === 'list' && <div className="order-column-head" aria-hidden="true"><span>Product</span><span>Case pack</span><span>Case price</span><span>Order cases</span></div>}
            {products.length ? products.map(product => <ProductCard list={layout === 'list'} key={product.id} product={product} value={quantities[product.id] || 0} onChange={qty => setQuantity(product.id, qty, product)} />) :
              Array.from({ length: 6 }, (_, index) => <div className="product-skeleton" aria-hidden="true" key={index} />)}
          </div>}
      {!frequent && pages > 1 && <div className="pagination">
        <span>Page {page} of {pages}</span>
        <button className="button secondary small" type="button" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}><ChevronLeft size={17} /> Previous</button>
        <button className="button secondary small" type="button" disabled={page >= pages || loading} onClick={() => setPage(page + 1)}>Next <ChevronRight size={17} /></button>
      </div>}
    </section>
  </div>;
}

export default function Buyer({ view, routeSearch, navigate, setTools }) {
  const [buyer, setBuyer] = useState(null);
  const [profileError, setProfileError] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [brand, setBrand] = useState('');
  const [inStock, setInStock] = useState(false);
  const [sort, setSort] = useState('relevance');
  const [layout, setLayout] = useState('list');
  const [frequent, setFrequent] = useState(false);
  const [page, setPage] = useState(1);
  const [catalogue, setCatalogue] = useState({ products: [], total: 0, categories: initialCategories });
  const [directory, setDirectory] = useState({ categories: [], loading: true, error: '' });
  const [directoryRetry, setDirectoryRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const [catalogueError, setCatalogueError] = useState('');
  const [revision, setRevision] = useState(0);
  const [lines, setLines] = useState([]);
  const [known, setKnown] = useState({});
  const [quote, setQuote] = useState(null);
  const [quoteFailure, setQuoteFailure] = useState(null);
  const [status, setStatus] = useState('Loading draft…');
  const [cartOpen, setCartOpen] = useState(false);
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 1199px)').matches);
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');
  const [listName, setListName] = useState('');
  const inputRef = useRef(null);
  const focusSearchOnCatalogue = useRef(false);
  const cartRef = useRef(null);
  const closeCart = useCallback(() => setCartOpen(false), []);
  const currentLines = useRef([]);
  const currentWrite = useRef(null);
  const ready = useRef(false);
  const active = useRef(true);
  const saveTimer = useRef(null);
  const submitLock = useRef(false);
  const draftReview = useRef(null);
  const quantities = useMemo(() => Object.fromEntries(lines.map(line => [line.productId, line.qty])), [lines]);
  const currentSignature = useMemo(() => signature(lines), [lines]);
  const currentQuote = quote && signature(quote.lines) === currentSignature ? quote : null;
  const estimateStatus = !lines.length || currentQuote ? '' : quoteFailure === lines ? 'Estimate unavailable' : 'Updating estimate…';
  const count = lines.reduce((total, line) => total + line.qty, 0);
  const whatsappOrderLink = useMemo(() => {
    if (!buyer?.whatsappNumber || !lines.length) return '';
    const quotedProducts = new Map(quote?.lines.map(line => [line.productId, line]));
    const products = lines.map(({ productId }) => quotedProducts.get(productId) || known[productId]);
    if (products.some(product => !product)) return '';
    const rows = products.map(({ brand, name, pack, sku }, index) => {
      const { qty } = lines[index];
      const cases = qty === 1 ? 'case' : 'cases';
      return `${index + 1}. ${brand} ${name} — ${qty} ${cases}\n   ${sku} · ${pack}`;
    });
    const message = [
      'Hi Yak Valley,',
      'Please prepare this warehouse pickup order:',
      rows.join('\n\n'),
      `Total cases: ${count}`,
      'Please confirm availability and pricing. Thank you!'
    ].join('\n\n');
    return whatsappDraft(buyer.whatsappNumber, message);
  }, [buyer?.whatsappNumber, lines, quote, known, count]);
  const cartModal = compact && cartOpen;
  const requestKey = new URLSearchParams({ q: query, category, brand, inStock, page, limit, sort }).toString();
  const currentResults = catalogue.requestKey === requestKey && query === search.trim();
  const currentError = catalogueError?.key === requestKey ? catalogueError.message : '';
  const pending = !currentError && (!currentResults || loading);
  useOverlayFocus(cartModal, cartRef, closeCart);

  const searchBox = <SearchBox inputRef={inputRef} search={search} setSearch={changeSearch} onCommit={commitSearch} onCategory={openCategory}
    products={!pending && currentResults ? catalogue.suggestions || [] : []}
    categories={!pending && currentResults ? catalogue.suggestedCategories || [] : []}
    pending={pending && !currentError} onFocus={() => notice && setNotice('')} />;

  useEffect(() => {
    setTools(view === 'catalogue' ? null : <div className="buyer-tools">
      {searchBox}
      <button type="button" className="mobile-cart icon-button" aria-label={`Open current order with ${count} cases`} onClick={() => setCartOpen(true)}><ShoppingBag size={21} /><span>{count}</span></button>
    </div>);
  }, [search, count, view, notice, catalogue, pending, query, currentError, currentResults]);

  useEffect(() => {
    if (view === 'catalogue' && focusSearchOnCatalogue.current) {
      focusSearchOnCatalogue.current = false;
      inputRef.current?.focus();
    }
  }, [view]);

  useEffect(() => {
    const shortcuts = event => {
      const element = event.target;
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName) || element.isContentEditable;
      if (event.key === '/' && !typing && !document.querySelector('dialog[open]')) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener('keydown', shortcuts);
    return () => document.removeEventListener('keydown', shortcuts);
  }, []);

  useEffect(() => {
    const query = window.matchMedia('(max-width: 1199px)');
    function onChange(event) {
      setCompact(event.matches);
      if (!event.matches) closeCart();
    }
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [closeCart]);

  function receiveLines(next) {
    currentLines.current = next;
    setLines(next);
  }

  function queueDraftWrite() {
    const entry = currentWrite.current;
    if (!entry) return draftWrites;
    clearTimeout(saveTimer.current);
    currentWrite.current = null;
    draftWrites = draftWrites.catch(() => {}).then(async () => {
      if (latestDraftWrite !== entry.id) return;
      try {
        await api('/draft', { method: 'PUT', body: { lines: entry.lines } });
        if (latestDraftWrite === entry.id) {
          saveLocal(draftKey, null);
          if (active.current) setStatus('Draft saved automatically');
        }
      } catch {
        if (active.current) setStatus('Draft stored on this device');
      }
    });
    return draftWrites;
  }

  function updateLines(next) {
    receiveLines(next);
    setError(previous => previous === fullDraft ? '' : previous);
    setStatus('Saving draft…');
    const entry = { id: crypto.randomUUID(), lines: next };
    latestDraftWrite = entry.id;
    currentWrite.current = entry;
    saveLocal(draftKey, entry);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(queueDraftWrite, 260);
  }

  async function loadBuyer() {
    setProfileError('');
    try {
      const response = await api('/buyer');
      if (!active.current) return;
      setBuyer(response);
      if (!ready.current) {
        ready.current = true;
        const pending = savedLocal(draftKey);
        if (pending) updateLines(pending.lines);
        else {
          receiveLines(response.draft?.lines || []);
          setStatus('Draft saved automatically');
        }
      }
    } catch (requestError) {
      if (active.current) {
        setProfileError(requestError.message);
        setStatus('Draft unavailable');
      }
    }
  }

  useEffect(() => {
    active.current = true;
    void loadBuyer();
    return () => {
      active.current = false;
      void queueDraftWrite();
      setTools(null);
    };
  }, []);

  useEffect(() => () => draftReview.current?.abort(), [view, routeSearch]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setCatalogueError('');
    api(`/products?${requestKey}`, { signal: controller.signal }).then(response => {
      if (controller.signal.aborted) return;
      setCatalogue({ ...response, requestKey });
      setKnown(items => ({ ...items, ...Object.fromEntries(response.products.map(product => [product.id, product])) }));
    }).catch(requestError => {
      if (requestError.name !== 'AbortError' && !controller.signal.aborted) setCatalogueError({ key: requestKey, message: requestError.message });
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [requestKey, revision]);

  useEffect(() => {
    if (view !== 'categories') return;
    const controller = new AbortController();
    setDirectory(previous => ({ ...previous, loading: true, error: '' }));
    api('/categories', { signal: controller.signal })
      .then(response => { if (!controller.signal.aborted) setDirectory({ ...response, loading: false, error: '' }); })
      .catch(error => {
        if (!controller.signal.aborted) setDirectory({ categories: [], loading: false, error: error.message });
      });
    return () => controller.abort();
  }, [view, directoryRetry]);

  useEffect(() => {
    if (search.trim() === query) return;
    const timer = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 170);
    return () => clearTimeout(timer);
  }, [search, query]);

  useEffect(() => {
    if (!ready.current || !lines.length) {
      setQuote(null);
      return;
    }
    const controller = new AbortController();
    quoteItems(lines, controller.signal).then(fresh => {
      if (!controller.signal.aborted) setQuote(fresh);
    }).catch(() => {
      if (!controller.signal.aborted) setQuoteFailure(lines);
    });
    return () => controller.abort();
  }, [lines]);

  function changeSearch(value) {
    setSearch(value);
    setFrequent(false);
    if (view !== 'catalogue') {
      focusSearchOnCatalogue.current = true;
      navigate('catalogue');
    }
  }

  function commitSearch(value) {
    changeSearch(value);
    setQuery(value.trim());
    setPage(1);
  }

  function clearFilters() {
    setCategory('');
    setBrand('');
    setInStock(false);
    setPage(1);
  }

  function openCategory(name) {
    clearFilters();
    setCategory(name);
    setFrequent(false);
    setSearch('');
    setQuery('');
    navigate('catalogue');
  }

  function openFrequent(value) {
    setFrequent(value);
    setSearch('');
    setQuery('');
    clearFilters();
  }

  function setQuantity(productId, quantity, product) {
    if (!ready.current || busy) return;
    const previous = currentLines.current;
    const exists = previous.some(line => line.productId === productId);
    if (!exists && !quantity) return;
    if (!exists && previous.length >= maxDraftProducts) {
      setError(fullDraft);
      return;
    }
    if (product) setKnown(items => ({ ...items, [product.id]: product }));
    const next = exists
      ? previous.map(line => line.productId === productId ? { productId, qty: quantity } : line).filter(line => line.qty > 0)
      : [...previous, { productId, qty: quantity }];
    updateLines(next);
  }

  const updateTrackedOrder = useCallback(order => {
    setBuyer(previous => ({ ...previous, orders: previous.orders.map(saved => saved.id === order.id ? order : saved) }));
  }, []);

  async function reviewDraft(source, preview, applyUnchanged = false) {
    draftReview.current?.abort();
    const controller = new AbortController();
    draftReview.current = controller;
    setError('');
    try {
      const response = await preview(controller.signal);
      if (controller.signal.aborted) return;
      if (applyUnchanged && !currentLines.current.length && !response.exceptions.length && response.lines.length) {
        applyDraftLines(response.lines);
        return;
      }
      setDialog({ type: 'exceptions', source, ...response });
    } catch (requestError) {
      if (!controller.signal.aborted) setError(requestError.message);
    }
  }

  function beginReorder(order) {
    void reviewDraft(order.number, signal => api(`/orders/${order.id}/reorder`, { signal }), true);
  }

  function beginList(list) {
    void reviewDraft(list.name, async signal => {
      const response = await quoteItems(list.lines, signal);
      const lines = response.lines.map(line => ({
        productId: line.productId,
        qty: Math.min(line.qty, line.available ?? line.qty)
      })).filter(line => line.qty > 0);
      return { lines, exceptions: response.exceptions || [] };
    });
  }

  function applyDraftLines(next) {
    updateLines(next.map(({ productId, qty }) => ({ productId, qty })));
    setDialog(null);
    setNotice('Draft updated. Review your current order when ready.');
    navigate('catalogue');
  }

  function openSaveList() {
    draftReview.current?.abort();
    if (!lines.length) { setError('Add products to the current order before saving a list.'); return; }
    setCartOpen(false);
    setListName('');
    setError('');
    setDialog({ type: 'saveList' });
  }

  async function saveList(event) {
    event.preventDefault();
    if (!listName.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      await api('/lists', { method: 'POST', body: { name: listName.trim(), lines } });
      await loadBuyer();
      setDialog(null);
      setNotice(`“${listName.trim()}” saved to your lists.`);
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  async function deleteList() {
    setBusy(true);
    setError('');
    try {
      await api(`/lists/${dialog.list.id}`, { method: 'DELETE' });
      await loadBuyer();
      setDialog(null);
      setNotice('Saved list deleted.');
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  async function prepareCheckout() {
    draftReview.current?.abort();
    setError('');
    setNotice('');
    setCartOpen(false);
    setBusy(true);
    const before = signature(currentLines.current);
    try {
      const fresh = await quoteItems(currentLines.current);
      if (before !== signature(currentLines.current)) return;
      setQuote(fresh);
      if (fresh.exceptions?.length) {
        setError('Some products exceed available stock. Update the quantities in your current order.');
        setCartOpen(true);
        return;
      }
      setReference(savedLocal(orderKey)?.reference || '');
      setDialog({ type: 'checkout', quote: fresh });
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  async function submitOrder() {
    if (submitLock.current) return;
    submitLock.current = true;
    setBusy(true);
    setError('');
    try {
      await queueDraftWrite();
      const fingerprint = quoteSignature(dialog.quote) + '|' + reference.trim();
      const saved = savedLocal(orderKey);
      const key = saved?.fingerprint === fingerprint ? saved.key : crypto.randomUUID();
      saveLocal(orderKey, { fingerprint, key, reference: reference.trim() });
      const { order } = await api('/orders', {
        method: 'POST', headers: { 'Idempotency-Key': key },
        body: { lines: dialog.quote.lines.map(({ productId, qty, unitPrice }) => ({ productId, qty, unitPrice })), reference: reference.trim() }
      });
      saveLocal(orderKey, null);
      saveLocal(draftKey, null);
      receiveLines([]);
      setStatus('Draft saved automatically');
      setDialog({ type: 'success', order });
      void loadBuyer();
      setRevision(value => value + 1);
    } catch (requestError) {
      if (requestError.status === 409) {
        try {
          const fresh = await quoteItems(currentLines.current);
          setQuote(fresh);
          if (Array.isArray(fresh.exceptions) && fresh.exceptions.length) {
            setDialog(null);
            setCartOpen(true);
            setError('Stock changed while you were reviewing. Adjust the quantities in your current order.');
          } else {
            setDialog({ type: 'checkout', quote: fresh });
            setError('Prices changed while you were reviewing. Confirm the updated total before submitting.');
          }
        } catch (quoteError) { setError(quoteError.message); }
      } else { setError(requestError.message); }
    } finally {
      submitLock.current = false;
      setBusy(false);
    }
  }

  const closeDialog = () => { setDialog(null); setError(''); };
  const catalogueData = frequent
    ? { products: buyer?.frequent || [], total: buyer?.frequent?.length || 0 }
    : currentResults ? catalogue : { products: [], total: 0 };
  const categories = catalogue.categories?.map(entry => typeof entry === 'string' ? entry : entry.name).filter(Boolean) || initialCategories;

  return <div className="buyer-main">
    <div className="buyer-content" inert={cartModal || undefined}>
      {profileError && <div className="notice-bar"><Alert>{profileError}</Alert><button type="button" className="button secondary small" onClick={loadBuyer}>Retry account</button></div>}
      {!dialog && error && <div className="notice-bar"><Alert>{error}</Alert><button type="button" className="icon-button" onClick={() => setError('')} aria-label="Dismiss error"><X size={17} /></button></div>}
      {notice && <div className="notice-bar"><Alert tone="good">{notice}</Alert><button type="button" className="icon-button" onClick={() => setNotice('')} aria-label="Dismiss notice"><X size={17} /></button></div>}
      {view === 'catalogue' && <Catalogue {...catalogueData} categories={categories} page={page} searchBox={searchBox}
        categoryMatches={currentResults ? catalogue.categoryMatches || [] : []} brands={currentResults ? catalogue.brands || [] : []}
        brand={brand} setBrand={value => { setBrand(value); setPage(1); }}
        inStock={inStock} setInStock={value => { setInStock(value); setPage(1); }} clearFilters={clearFilters}
        draftReady={Boolean(buyer)} onPaste={() => { setError(''); setNotice(''); setDialog({ type: 'paste' }); }}
        setPage={next => { setPage(next); document.querySelector('.products-section')?.scrollIntoView(); }}
        category={category} setCategory={value => { setCategory(value); setPage(1); }} search={search.trim()}
        sort={sort} setSort={value => { setSort(value); setPage(1); }} layout={layout} setLayout={setLayout}
        frequent={frequent} setFrequent={openFrequent} quantities={quantities} setQuantity={setQuantity}
        loading={frequent ? !buyer && !profileError : pending} error={frequent ? profileError : currentError}
        onRetry={() => setRevision(value => value + 1)} />}
      {view === 'categories' && <CategoryDirectory result={directory} choose={openCategory} onRetry={() => setDirectoryRetry(value => value + 1)} />}
      {buyer && view === 'reorder' && <OrderHistory orders={buyer.orders} beginReorder={beginReorder} reorderOnly />}
      {buyer && view === 'history' && <OrderHistory key={routeSearch} orders={buyer.orders} beginReorder={beginReorder} onTrackedOrder={updateTrackedOrder} focusOrder={Number(new URLSearchParams(routeSearch).get('id')) || null} />}
      {buyer && view === 'lists' && <Lists lists={buyer.lists} beginList={beginList} onDelete={list => {
        draftReview.current?.abort();
        setDialog({ type: 'deleteList', list });
      }} onSave={openSaveList} navigate={navigate} />}
      {buyer && view === 'invoices' && <Invoices invoices={buyer.invoices} />}
      {!buyer && !profileError && !['catalogue', 'categories'].includes(view) && <div role="status" className="loading-page">Loading your trade account…</div>}
    </div>
    {cartModal && <button type="button" tabIndex="-1" className="cart-backdrop" aria-label="Dismiss current order" onClick={closeCart} />}
    <Cart lines={lines} quote={quote} currentQuote={currentQuote} estimateStatus={estimateStatus} quantities={quantities} known={known} setQuantity={setQuantity} count={count} busy={busy}
      status={status} onClose={closeCart} open={cartModal} cartRef={cartRef} error={error} onReview={prepareCheckout} onSaveList={openSaveList} whatsapp={whatsappOrderLink} />
    <button type="button" className="mobile-order-bar" onClick={() => setCartOpen(true)}>
      <span><ShoppingBag size={19} /> Current order <strong>{count}</strong></span><span>{estimateStatus ? '—' : money(currentQuote?.total)} <ChevronRight size={18} /></span>
    </button>
    {dialog?.type === 'exceptions' && <Exceptions dialog={dialog} count={count} onClose={closeDialog} onApply={() => applyDraftLines(dialog.lines)} />}
    {dialog?.type === 'checkout' && <Checkout quote={dialog.quote} terms={buyer?.customer?.terms} onClose={closeDialog} onSubmit={submitOrder} busy={busy} error={error} reference={reference} setReference={setReference} />}
    {dialog?.type === 'success' && <Success order={dialog.order} whatsappNumber={buyer?.whatsappNumber} onClose={closeDialog} onHistory={() => {
      closeDialog(); navigate(`history?id=${dialog.order.id}`);
    }} />}
    {dialog?.type === 'paste' && <QuickOrder onClose={closeDialog} getDraft={() => currentLines.current} onApply={(next, added) => {
      updateLines(next);
      closeDialog();
      setNotice(`${added} ${added === 1 ? 'product added' : 'products added'} to your current order.`);
    }} />}
    {dialog?.type === 'saveList' && <Dialog heading="Save order as a list" onClose={closeDialog} busy={busy}>
      <form onSubmit={saveList}><p className="modal-copy">Save these {lines.length} products and their case quantities.</p>
        {error && <Alert>{error}</Alert>}
        <label className="field">List name<input required maxLength={65} value={listName} onChange={event => setListName(event.target.value)} placeholder="e.g. Weekly essentials" /></label>
        <div className="modal-actions"><button className="button secondary" type="button" onClick={closeDialog}>Cancel</button><button type="submit" className="button primary" disabled={busy || !listName.trim()}>Save list</button></div>
      </form>
    </Dialog>}
    {dialog?.type === 'deleteList' && <Dialog heading="Delete saved list?" onClose={closeDialog} busy={busy}>
      <p className="modal-copy">Remove “{dialog.list.name}” from your saved lists.</p>{error && <Alert>{error}</Alert>}
      <div className="modal-actions"><button className="button secondary" type="button" onClick={closeDialog}>Cancel</button><button className="button primary" type="button" onClick={deleteList} disabled={busy}>Delete list</button></div>
    </Dialog>}
  </div>;
}
