import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, Grid2X2, Package, Upload } from 'lucide-react';
import { api, maxDraftProducts, money } from './buyer-api.js';
import { Alert, Dialog, EmptyState } from './buyer-components.jsx';

const categoryPhotos = {
  'Rice & Grains': 'rice',
  'Lentils & Pulses': 'lentils',
  'Spices & Masala': 'spices',
  'Flour & Atta': 'flour',
  'Noodles & Snacks': 'snacks',
  'Oils & Ghee': 'oils',
  'Tea & Drinks': 'tea',
  'Pickles & Pantry': 'pantry',
  'Frozen Foods': 'frozen'
};

export function CategoryDirectory({ result, choose, onRetry }) {
  return <div className="buyer-page category-page">
    <header className="page-heading">
      <h1>Shop by category</h1>
      <p>Browse the wholesale range, then narrow it by brand or availability.</p>
    </header>
    {result.error ? <EmptyState icon={Grid2X2} title="Categories unavailable" text={result.error} action="Try again" onClick={onRetry} /> :
      result.loading ? <div className="category-directory" role="status" aria-label="Loading categories">
        {Array.from({ length: 6 }, (_, index) => <div className="category-skeleton" key={index} />)}
      </div> :
        <div className="category-directory">
          {result.categories.map(({ name, count }) => {
            const image = Object.hasOwn(categoryPhotos, name) && categoryPhotos[name];
            return <button key={name} type="button" className="category-card" onClick={() => choose(name)}>
              <span className="category-photo" aria-hidden="true">
                {image ? <img src={`/images/categories/${image}.jpg`} alt="" loading="lazy" /> : <Package size={31} strokeWidth={1.4} />}
              </span>
              <span className="category-card-body">
                <span><strong>{name}</strong><small>{count.toLocaleString('en-AU')} {count === 1 ? 'product' : 'products'}</small></span>
                <ChevronRight size={17} aria-hidden="true" />
              </span>
            </button>;
          })}
        </div>}
  </div>;
}

function rowMessage(row) {
  switch (row.status) {
    case 'ready': return row.existing
      ? `${row.existing} in draft + ${row.qty} pasted · ${row.proposed} cases`
      : `${row.qty} ${row.qty === 1 ? 'case' : 'cases'} to add`;
    case 'invalid': return 'Enter a SKU and a positive whole case quantity.';
    case 'unknown': return 'SKU not found.';
    case 'unavailable': return 'Unavailable for this order.';
    case 'shortage': return `${row.available} available, ${row.proposed} needed including the draft.`;
    case 'limit': return `Your draft already has ${maxDraftProducts} products.`;
    default: return '';
  }
}

export function QuickOrder({ getDraft, onApply, onClose }) {
  const [input, setInput] = useState('');
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const blocked = busy || reading;
  const editField = useRef(null);
  const reviewSummary = useRef(null);
  const approved = preview?.rows.filter(row => row.status === 'ready').length ?? 0;
  const issues = (preview?.rows.length ?? 0) - approved;

  useEffect(() => {
    if (preview) reviewSummary.current?.focus();
    else editField.current?.focus();
  }, [preview]);

  function change(value) {
    setInput(value);
    setPreview(null);
    setError('');
  }

  async function upload(event) {
    const [file] = event.target.files;
    if (!file) return;
    event.target.value = '';
    if (file.size > 30_000) {
      setError('Choose a CSV or TSV under 30 KB.');
      return;
    }
    setError('');
    setReading(true);
    try { change(await file.text()); }
    catch { setError('The file could not be read. Paste the two columns instead.'); }
    finally { setReading(false); }
  }

  async function review(event) {
    event.preventDefault();
    if (blocked) return;
    setBusy(true);
    setError('');
    try {
      const fresh = await api('/quick-order/preview', { method: 'POST', body: { text: input, draft: getDraft() } });
      if (!preview) setPreview(fresh);
      else if (JSON.stringify(fresh) !== JSON.stringify(preview)) {
        setPreview(fresh);
        setError('Stock, prices or the draft changed. Review the updated lines before adding them.');
      } else if (approved) {
        onApply(fresh.lines, approved);
      }
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  return <Dialog heading="Paste an order" onClose={onClose} className="quick-order-modal" busy={blocked}>
    <form onSubmit={review}>
      {error && <Alert>{error}</Alert>}
      {!preview ? <>
        <p className="modal-copy">Paste two columns from a spreadsheet or upload a CSV. Enter one SKU and its case quantity per row.</p>
        <label className="field">SKUs and cases
          <textarea ref={editField} autoFocus required readOnly={blocked} rows={6} maxLength={30_000} value={input} onChange={event => change(event.target.value)}
            placeholder={'SKU,Cases\nTIL-BAS-5,2\nWAI-CHK-075,1'} spellCheck="false" />
        </label>
        <div className="quick-order-input-actions">
          <label className="button secondary small file-label"><Upload size={15} /> Upload CSV
            <input className="sr-only" type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values" onChange={upload} disabled={blocked} />
          </label>
          <span>Up to {maxDraftProducts} rows</span>
        </div>
      </> : <>
        <p ref={reviewSummary} className="modal-copy" tabIndex={-1} role="status">{approved} ready to add{issues > 0 && ` · ${issues} need attention`}.</p>
        <ul className="quick-order-rows">
          {preview.rows.map(row => <li key={row.row} className={row.status === 'ready' ? '' : 'quick-order-issue'}>
            <div><strong>{row.name || row.sku || `Row ${row.row}`}</strong>
              {row.name && <small>{row.sku} · {row.pack}</small>}
            </div>
            <div><span>{rowMessage(row)}</span>{row.unitPrice !== undefined && <small>{money(row.unitPrice)} / case ex GST</small>}</div>
          </li>)}
        </ul>
        {issues > 0 && approved > 0 && <p className="modal-count">Adding ready lines skips the rows that need attention.</p>}
      </>}
      <div className="modal-actions">
        {preview && <button type="button" className="button secondary" disabled={busy} onClick={() => change(input)}>Edit list</button>}
        <button type="submit" className="button primary" disabled={blocked || (preview ? !approved : !input.trim())}>
          {reading ? 'Reading file…' : busy ? 'Checking…' : preview ? `Add ${approved} ${approved === 1 ? 'product' : 'products'} to draft` : 'Review SKUs'}
        </button>
      </div>
    </form>
  </Dialog>;
}
