import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight, Bookmark, Box, Boxes, ChevronDown, ClipboardList, History,
  Landmark, LayoutGrid, Menu, ReceiptText, Store, Users, X
} from 'lucide-react';
import Buyer from './Buyer.jsx';
import Seller from './Seller.jsx';
import { useOverlayFocus } from './use-overlay-focus.js';

const brandName = 'Kinmel Bazaar Wholesale';
const sellerName = 'Kinmel Bazaar Operations';

function Brand({ href, className }) {
  return <a className={className} href={href} aria-label={`${brandName} home`}>
    <img src="/kinmel-logo.jpg" width="39" height="39" alt="" />
    <span>Kinmel <span className="brand-accent">Bazaar</span><small>WHOLESALE</small></span>
  </a>;
}

const buyerLinks = [
  ['catalogue', 'Catalogue', LayoutGrid],
  ['categories', 'Categories', Boxes],
  ['reorder', 'Quick reorder', History],
  ['lists', 'Saved lists', Bookmark],
  ['history', 'Order history', ClipboardList],
  ['invoices', 'Invoices', ReceiptText]
];

const sellerLinks = [
  ['overview', 'Overview', LayoutGrid],
  ['orders', 'Orders', ClipboardList],
  ['inventory', 'Inventory', Box],
  ['catalogue', 'Product catalogue', Boxes],
  ['customers', 'Customers', Users],
  ['invoices', 'Invoices', ReceiptText],
  ['tax', 'GST & accounting', Landmark]
];

function currentRoute() {
  const [path, search = ''] = location.hash.slice(2).split('?');
  const [role, requestedView] = path.split('/');
  const seller = role === 'seller';
  const links = seller ? sellerLinks : buyerLinks;
  const view = links.some(([id]) => id === requestedView) ? requestedView : links[0][0];
  return { role: seller ? 'seller' : 'buyer', view, search };
}

export default function App() {
  const [{ role, view, search }, setRoute] = useState(currentRoute);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [tools, setTools] = useState(null);
  const menuRef = useRef(null);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  useOverlayFocus(menuOpen, menuRef, closeMenu);
  const isSeller = role === 'seller';
  const orderHome = !isSeller && view === 'catalogue';
  const links = isSeller ? sellerLinks : buyerLinks;
  const home = `#/${role}/${links[0][0]}`;
  const accountName = isSeller ? sellerName : 'Himalayan Grocers';

  useEffect(() => {
    const onRoute = () => {
      setRoute(currentRoute());
      setMenuOpen(false);
      setAccountOpen(false);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onRoute);
    return () => window.removeEventListener('hashchange', onRoute);
  }, []);

  useEffect(() => {
    document.title = `${links.find(([id]) => id === view)?.[1] || 'Catalogue'} · ${brandName}`;
  }, [links, view]);

  useEffect(() => {
    if (!accountOpen) return;
    function escape(event) {
      if (event.key === 'Escape') { setMenuOpen(false); setAccountOpen(false); }
    }
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [accountOpen]);

  useEffect(() => {
    const mobile = window.matchMedia(orderHome ? '(max-width: 1060px)' : '(max-width: 860px)');
    const handleResize = () => { if (!mobile.matches) setMenuOpen(false); };
    mobile.addEventListener('change', handleResize);
    return () => mobile.removeEventListener('change', handleResize);
  }, [orderHome]);

  function navigate(next, nextRole = role) {
    location.hash = `/${nextRole}/${next}`;
    setMenuOpen(false);
    setAccountOpen(false);
    window.scrollTo(0, 0);
  }

  function switchRole() {
    navigate(isSeller ? 'catalogue' : 'overview', isSeller ? 'buyer' : 'seller');
  }

  return <div className={`app-shell ${isSeller ? 'seller-shell' : 'buyer-shell'}${orderHome ? ' order-home' : ''}`}>
    <a href="#workspace" className="skip-link" onClick={event => {
      event.preventDefault();
      document.getElementById('workspace')?.focus();
    }}>Skip to content</a>
    {menuOpen && <button type="button" tabIndex="-1" className="nav-backdrop" onClick={closeMenu} aria-label="Dismiss navigation" />}
    <aside ref={menuRef} className={`sidebar ${menuOpen ? 'menu-open' : ''}`} role={menuOpen ? 'dialog' : undefined}
      aria-modal={menuOpen || undefined} aria-label={menuOpen ? 'Workspace navigation' : undefined}>
      <Brand className="brand" href={home} />
      <button type="button" className="sidebar-close icon-button" onClick={closeMenu} aria-label="Close navigation" data-initial-focus><X size={20} /></button>
      <div className="nav-content">
        <div className="nav-heading">{isSeller ? 'SELLER WORKSPACE' : 'BUYER WORKSPACE'}</div>
        <nav aria-label={isSeller ? 'Seller navigation' : 'Buyer navigation'}>
          {links.map(([id, label, Icon]) => <a key={id} href={`#/${role}/${id}`} className={view === id ? 'selected' : ''} aria-current={view === id ? 'page' : undefined} onClick={() => { setMenuOpen(false); window.scrollTo(0, 0); }}>
            <Icon size={18} strokeWidth={1.8} /><span>{label}</span>
          </a>)}
        </nav>
      </div>
      <div className="sidebar-bottom">
        <button type="button" className="switch-button" onClick={switchRole}><ArrowLeftRight size={17} /> <span>{isSeller ? 'Switch to buyer' : 'Switch to seller'}</span></button>
        <div className="sidebar-location"><Store size={16} /><span>Australian trade accounts</span></div>
      </div>
    </aside>
    <div className="app-right" inert={menuOpen || undefined}>
      <header className="topbar">
        <button type="button" className="menu-button icon-button" onClick={() => setMenuOpen(!menuOpen)} aria-expanded={menuOpen} aria-label="Open navigation"><Menu size={21} /></button>
        <Brand className="mobile-brand" href={home} />
        {orderHome ? <nav className="order-home-nav" aria-label="Buyer navigation">
          {buyerLinks.map(([id, label]) => <a key={id} href={`#/buyer/${id}`} aria-current={id === view ? 'page' : undefined}>{label}</a>)}
        </nav> : isSeller ? <div className="seller-toplabel"><Store size={17} /> <span>Seller workspace</span></div> : tools}
        <div className="topbar-right">
          <button type="button" className="account-button" onClick={() => setAccountOpen(!accountOpen)} aria-expanded={accountOpen}>
            <span className="avatar">{isSeller ? 'KB' : 'HG'}</span>
            <span className="account-label">{accountName}<small>{isSeller ? 'Seller access' : 'Trade account'}</small></span>
            <span className="sr-only phone-account-label">{accountName} account</span>
            <ChevronDown size={15} className="account-chevron" />
          </button>
          {accountOpen && <div className="account-menu">
            <strong>{accountName}</strong>
            <span>{isSeller ? 'Seller demo account' : 'Wholesale demo account'}</span>
            <button type="button" className="button subtle" onClick={switchRole}><ArrowLeftRight size={15} />{isSeller ? 'Switch to buyer' : 'Switch to seller'}</button>
          </div>}
        </div>
      </header>
      <main id="workspace" tabIndex="-1">
        {isSeller ? <div className="seller-main"><Seller view={view} search={search} navigate={navigate} /></div> : <Buyer view={view} routeSearch={search} navigate={navigate} setTools={setTools} />}
      </main>
    </div>
  </div>;
}
