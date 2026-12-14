(() => {
'use strict';

/* ---------- helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const app = $('#app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const money = (n, lt) => fmt.format(n) + (lt === 'rent' ? '<small>/mo</small>' : '');
const moneyText = (n, lt) => fmt.format(n) + (lt === 'rent' ? '/mo' : '');
const date = (d) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const debounce = (fn, ms = 300) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

const TYPES = { house: 'House', apartment: 'Apartment', condo: 'Condo', townhouse: 'Townhouse', land: 'Land', commercial: 'Commercial' };
const STATUSES = { active: 'Active', pending: 'Pending', sold: 'Sold', rented: 'Rented', draft: 'Draft' };
const ROLES = { admin: 'Admin', agent: 'Agent', user: 'User' };

const state = { token: localStorage.getItem('haven_token'), user: null, favs: new Set() };
const isStaff = () => state.user && ['admin', 'agent'].includes(state.user.role);
const isAdmin = () => state.user && state.user.role === 'admin';

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(state.token ? { Authorization: 'Bearer ' + state.token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || 'Something went wrong. Please try again.');
    err.details = data?.details;
    err.status = res.status;
    throw err;
  }
  return data;
}

function toast(msg, bad = false) {
  const el = document.createElement('div');
  el.className = 'toast' + (bad ? ' bad' : '');
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), 3600);
}

const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };

/* ---------- property illustration (used when a listing has no photo) ---------- */
function placeholder(p) {
  const palettes = [['#cfe3dc', '#1d6b60'], ['#ebe1c6', '#8a6a1f'], ['#d6dfea', '#34507a'], ['#ecd8d2', '#8a4a3c'], ['#dbe5d0', '#4c6b2a']];
  const [bg, fg] = palettes[p.id % palettes.length];
  let shape;
  if (['apartment', 'condo', 'commercial'].includes(p.type)) {
    const win = [];
    for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) win.push(`<rect x='${150 + c * 40}' y='${58 + r * 30}' width='20' height='16' fill='${bg}'/>`);
    shape = `<rect x='130' y='40' width='140' height='170' fill='${fg}'/>${win.join('')}<rect x='188' y='180' width='24' height='30' fill='${bg}'/>`;
  } else if (p.type === 'land') {
    shape = `<circle cx='310' cy='60' r='22' fill='${fg}' opacity='.5'/><path d='M0 210 Q100 120 200 190 T400 170 V260 H0Z' fill='${fg}' opacity='.75'/><path d='M0 235 Q140 180 260 225 T400 215 V260 H0Z' fill='${fg}'/>`;
  } else {
    shape = `<polygon points='110,110 200,48 290,110' fill='${fg}'/><rect x='125' y='110' width='150' height='100' fill='${fg}' opacity='.85'/><rect x='186' y='150' width='28' height='60' fill='${bg}'/><rect x='140' y='128' width='30' height='26' fill='${bg}'/><rect x='230' y='128' width='30' height='26' fill='${bg}'/>`;
  }
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 260'><rect width='400' height='260' fill='${bg}'/>${shape}<rect y='210' width='400' height='50' fill='${fg}' opacity='.18'/></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}
const photo = (p) => p.image_url || placeholder(p);
// Fall back to the illustration if a photo URL is broken.
document.addEventListener('error', (e) => {
  const t = e.target;
  if (t.tagName === 'IMG' && t.dataset.pid && !t.dataset.fell) {
    t.dataset.fell = '1';
    t.src = placeholder({ id: +t.dataset.pid, type: t.dataset.ptype });
  }
}, true);
const imgTag = (p, cls = '') => `<img class="${cls}" src="${esc(photo(p))}" alt="" loading="lazy" data-pid="${p.id}" data-ptype="${esc(p.type)}">`;

const specs = (p) => {
  const out = [];
  if (p.type !== 'land') {
    out.push(p.bedrooms === 0 ? 'Studio' : `${p.bedrooms} bd`);
    out.push(`${p.bathrooms} ba`);
  }
  if (p.area_sqft) out.push(p.type === 'land' && p.area_sqft >= 43560 ? `${(p.area_sqft / 43560).toFixed(1)} acres` : `${p.area_sqft.toLocaleString()} sqft`);
  return out.map((s) => `<li>${s}</li>`).join('');
};
const badge = (s) => `<span class="status-badge st-${s}">${STATUSES[s]}</span>`;
const heart = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-8-4.900-9.500-10C1.500 7.500 3.800 5 6.700 5c2 0 3.600 1 5.300 3 1.700-2 3.300-3 5.300-3 2.900 0 5.200 2.500 4.200 6-1.500 5.100-9.500 10-9.500 10z"/></svg>';

function card(p) {
  const saved = state.favs.has(p.id);
  return `<article class="card">
    <div class="card-img">${imgTag(p)}
      <div class="tag"><span class="pill">${p.listing_type === 'rent' ? 'For rent' : 'For sale'}</span>${p.featured ? '<span class="pill feat">Featured</span>' : ''}</div>
      <button class="fav ${saved ? 'on' : ''}" data-action="fav" data-id="${p.id}" aria-pressed="${saved}" aria-label="${saved ? 'Remove from saved' : 'Save this property'}">${heart}</button>
    </div>
    <div class="card-body">
      <div class="price">${money(p.price, p.listing_type)}</div>
      <h3><a href="#/property/${p.id}">${esc(p.title)}</a></h3>
      <p class="addr">${esc(p.address)}, ${esc(p.city)}${p.state ? ', ' + esc(p.state) : ''}</p>
      <ul class="specs">${specs(p)}</ul>
    </div></article>`;
}

/* ---------- modal ---------- */
const modal = $('#modal');
modal.addEventListener('click', (e) => { if (e.target === modal) modal.close(); });
const openModal = (html) => { modal.innerHTML = `<div class="modal-in">${html}</div>`; modal.showModal(); };
const closeModal = () => modal.open && modal.close();
function confirmBox(title, text, label = 'Delete') {
  return new Promise((resolve) => {
    openModal(`<h2>${esc(title)}</h2><p class="muted">${esc(text)}</p>
      <div class="modal-actions"><button class="btn" data-c="0">Cancel</button><button class="btn danger solid" data-c="1">${esc(label)}</button></div>`);
    const done = (v) => { modal.removeEventListener('click', onClick); modal.removeEventListener('close', onClose); closeModal(); resolve(v); };
    const onClick = (e) => { const b = e.target.closest('[data-c]'); if (b) done(b.dataset.c === '1'); };
    const onClose = () => resolve(false);
    modal.addEventListener('click', onClick);
    modal.addEventListener('close', onClose, { once: true });
  });
}

/* ---------- auth + top bar ---------- */
function renderTopbar() {
  const u = state.user;
  const h = location.hash || '#/';
  const cur = (p) => (h.startsWith(p) ? ' aria-current="page"' : '');
  $('#topbar').innerHTML = `<div class="wrap bar">
    <a class="brand" href="#/">Haven<span>Realty</span></a>
    <nav aria-label="Main">
      <a href="#/"${h === '#/' || h === '' || h.startsWith('#/property') ? ' aria-current="page"' : ''}>Browse</a>
      ${u ? `<a href="#/saved"${cur('#/saved')}>Saved</a>` : ''}
      ${isStaff() ? `<a href="#/dashboard/overview"${cur('#/dashboard')}>Dashboard</a>` : ''}
    </nav>
    <div class="who">${u
      ? `<span class="me">${esc(u.name)}<em class="role role-${u.role}">${ROLES[u.role]}</em></span><button class="btn ghost" data-action="logout">Sign out</button>`
      : `<a class="btn ghost" href="#/login">Sign in</a><a class="btn primary" href="#/register">Create account</a>`}</div></div>`;
}

async function loadFavs() {
  state.favs = new Set();
  if (state.user) { try { (await api('/favorites/ids')).forEach((id) => state.favs.add(id)); } catch { /* ignore */ } }
}

function setSession(data) {
  state.token = data.token; state.user = data.user;
  localStorage.setItem('haven_token', data.token);
}
function clearSession() {
  state.token = null; state.user = null; state.favs = new Set();
  localStorage.removeItem('haven_token');
}

function authPage(mode) {
  const login = mode === 'login';
  app.innerHTML = `<div class="auth"><h1>${login ? 'Sign in' : 'Create your account'}</h1>
    <p class="muted">${login ? 'Welcome back.' : 'Save properties and contact agents in one click.'}</p>
    <div class="panel"><form data-form="${mode}" novalidate>
      <div class="form-error" role="alert"></div>
      ${login ? '' : field('name', 'Full name', '', { autocomplete: 'name' })}
      ${field('email', 'Email', '', { type: 'email', autocomplete: 'email' })}
      ${field('password', 'Password', '', { type: 'password', autocomplete: login ? 'current-password' : 'new-password', hint: login ? '' : 'At least 8 characters.' })}
      <button class="btn primary" type="submit">${login ? 'Sign in' : 'Create account'}</button>
    </form></div>
    <p class="muted" style="margin-top:16px">${login ? 'New here? <a href="#/register">Create an account</a>' : 'Already registered? <a href="#/login">Sign in</a>'}</p></div>`;
}

/* ---------- form helpers ---------- */
function field(name, label, value = '', o = {}) {
  const type = o.type || 'text';
  const attrs = [`name="${name}"`, `id="f-${name}"`, `type="${type}"`, `value="${esc(value)}"`];
  if (o.autocomplete) attrs.push(`autocomplete="${o.autocomplete}"`);
  if (o.step) attrs.push(`step="${o.step}"`);
  if (o.min !== undefined) attrs.push(`min="${o.min}"`);
  if (o.placeholder) attrs.push(`placeholder="${esc(o.placeholder)}"`);
  return `<div class="field"><label for="f-${name}">${label}</label><input ${attrs.join(' ')}>${o.hint ? `<span class="muted" style="font-size:.82rem">${o.hint}</span>` : ''}<span class="err" data-err="${name}"></span></div>`;
}
function select(name, label, options, value) {
  return `<div class="field"><label for="f-${name}">${label}</label><select name="${name}" id="f-${name}">${
    Object.entries(options).map(([k, v]) => `<option value="${esc(k)}"${String(k) === String(value) ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select><span class="err" data-err="${name}"></span></div>`;
}
function showErrors(form, err) {
  $$('.field', form).forEach((f) => f.classList.remove('invalid'));
  $$('[data-err]', form).forEach((s) => (s.textContent = ''));
  const box = $('.form-error', form);
  if (box) box.textContent = err.message;
  Object.entries(err.details || {}).forEach(([k, m]) => {
    const s = $(`[data-err="${k}"]`, form);
    if (s) { s.textContent = m; s.closest('.field').classList.add('invalid'); }
  });
  const first = $('.invalid input, .invalid select, .invalid textarea', form);
  if (first) first.focus();
}
async function submitting(form, fn) {
  const btn = $('[type=submit]', form);
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = 'Please wait…';
  try { await fn(); } catch (err) { showErrors(form, err); } finally { btn.disabled = false; btn.textContent = label; }
}

/* ---------- public: browse ---------- */
const filters = { q: '', listing_type: '', type: '', city: '', min_price: '', max_price: '', beds: '', baths: '', sort: 'featured', page: 1 };
let reqId = 0;

async function listingsPage() {
  app.innerHTML = `
  <section class="hero"><div class="wrap">
    <h1>Find a place that fits how you live.</h1>
    <p>Browse homes for sale and rent, filter by what matters, and message the listing agent directly.</p>
    <div class="searchbar">
      <input type="search" data-filter="q" value="${esc(filters.q)}" placeholder="Search by city, street or keyword" aria-label="Search properties">
      <div class="seg" role="group" aria-label="Listing type">
        ${[['', 'All'], ['sale', 'Buy'], ['rent', 'Rent']].map(([v, l]) => `<button type="button" data-action="seg" data-value="${v}" aria-pressed="${filters.listing_type === v}">${l}</button>`).join('')}
      </div>
    </div></div></section>
  <div class="wrap layout">
    <aside class="filters" aria-label="Filters"><h2>Filters</h2>
      <div class="field"><label for="ff-type">Property type</label><select id="ff-type" data-filter="type"><option value="">Any type</option>${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div class="field"><label for="ff-city">City</label><select id="ff-city" data-filter="city"><option value="">Any city</option></select></div>
      <div class="field"><span>Price</span><div class="row2"><input type="number" min="0" data-filter="min_price" placeholder="Min" aria-label="Minimum price"><input type="number" min="0" data-filter="max_price" placeholder="Max" aria-label="Maximum price"></div></div>
      <div class="row2">
        <div class="field"><label for="ff-beds">Bedrooms</label><select id="ff-beds" data-filter="beds"><option value="">Any</option>${[1, 2, 3, 4].map((n) => `<option value="${n}">${n}+</option>`).join('')}</select></div>
        <div class="field"><label for="ff-baths">Bathrooms</label><select id="ff-baths" data-filter="baths"><option value="">Any</option>${[1, 2, 3].map((n) => `<option value="${n}">${n}+</option>`).join('')}</select></div>
      </div>
      <button class="btn" style="width:100%" data-action="reset-filters">Clear filters</button>
    </aside>
    <section aria-live="polite">
      <div class="results-head"><p id="count">Loading…</p>
        <label class="sort">Sort by <select data-filter="sort">
          ${[['featured', 'Recommended'], ['newest', 'Newest'], ['price_asc', 'Price: low to high'], ['price_desc', 'Price: high to low'], ['area_desc', 'Largest']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}
        </select></label></div>
      <div id="results" class="grid"></div><nav id="pager" class="pager" aria-label="Pages"></nav>
    </section></div>`;
  // restore filter values
  $$('[data-filter]').forEach((el) => { if (el.dataset.filter !== 'q') el.value = filters[el.dataset.filter]; });
  api('/properties/cities').then((cities) => {
    const sel = $('#ff-city'); if (!sel) return;
    sel.innerHTML = '<option value="">Any city</option>' + cities.map((c) => `<option>${esc(c)}</option>`).join('');
    sel.value = filters.city;
  }).catch(() => {});
  loadResults();
}

async function loadResults() {
  const box = $('#results'); if (!box) return;
  const id = ++reqId;
  box.classList.add('loading');
  const qs = new URLSearchParams({ limit: 9 });
  Object.entries(filters).forEach(([k, v]) => { if (v !== '' && v != null) qs.set(k, v); });
  try {
    const d = await api('/properties?' + qs);
    if (id !== reqId) return;
    $('#count').textContent = `${d.total} ${d.total === 1 ? 'property' : 'properties'}`;
    box.innerHTML = d.items.length ? d.items.map(card).join('')
      : `<div class="state"><h3>No properties match these filters</h3><p>Try widening the price range or clearing a filter.</p><button class="btn primary" data-action="reset-filters">Clear filters</button></div>`;
    $('#pager').innerHTML = d.pages > 1
      ? `<button class="btn" data-action="page" data-page="${d.page - 1}" ${d.page <= 1 ? 'disabled' : ''}>Previous</button><span>Page ${d.page} of ${d.pages}</span><button class="btn" data-action="page" data-page="${d.page + 1}" ${d.page >= d.pages ? 'disabled' : ''}>Next</button>` : '';
  } catch (err) {
    if (id !== reqId) return;
    box.innerHTML = `<div class="state"><h3>We couldn't load properties</h3><p>${esc(err.message)}</p><button class="btn primary" data-action="retry">Try again</button></div>`;
  } finally { box.classList.remove('loading'); }
}
const loadSoon = debounce(loadResults, 300);

/* ---------- public: detail ---------- */
async function propertyPage(id) {
  app.innerHTML = '<div class="wrap"><p class="muted" style="padding:40px 0">Loading…</p></div>';
  let p;
  try { p = await api('/properties/' + id); } catch (err) {
    app.innerHTML = `<div class="wrap"><div class="state" style="margin-top:40px"><h3>${esc(err.message)}</h3><p>It may have been removed or is no longer available.</p><a class="btn primary" href="#/">Browse properties</a></div></div>`;
    return;
  }
  document.title = `${p.title} · Haven Realty`;
  const saved = state.favs.has(p.id);
  const closed = ['sold', 'rented'].includes(p.status);
  app.innerHTML = `<div class="wrap">
    <div class="crumbs"><a href="#/">← All properties</a></div>
    <div class="detail">
      <div>
        <div class="detail-img">${imgTag(p)}</div>
        <h1>${esc(p.title)}</h1>
        <p class="muted" style="margin:0">${esc(p.address)}, ${esc(p.city)}${p.state ? ', ' + esc(p.state) : ''}</p>
        <div class="price">${money(p.price, p.listing_type)} ${p.status !== 'active' ? badge(p.status) : ''}</div>
        <dl class="facts">
          ${p.type !== 'land' ? `<div><dt>Bedrooms</dt><dd>${p.bedrooms === 0 ? 'Studio' : p.bedrooms}</dd></div><div><dt>Bathrooms</dt><dd>${p.bathrooms}</dd></div>` : ''}
          ${p.area_sqft ? `<div><dt>Area</dt><dd>${p.area_sqft.toLocaleString()} sqft</dd></div>` : ''}
          <div><dt>Type</dt><dd>${TYPES[p.type]}</dd></div>
          <div><dt>Listed</dt><dd>${date(p.created_at)}</dd></div>
        </dl>
        <h2 style="font-size:1.25rem;margin-bottom:8px">About this property</h2>
        <p style="white-space:pre-wrap;max-width:68ch">${esc(p.description || 'No description yet.')}</p>
      </div>
      <aside class="side"><div class="panel">
        <h2>${closed ? 'No longer available' : 'Ask about this property'}</h2>
        <p class="muted" style="margin:0 0 14px">Listed by ${esc(p.agent_name || 'Haven Realty')}</p>
        ${p.status === 'draft' ? '<div class="notice">This is a draft. Only you and admins can see it.</div>' : ''}
        <div style="display:flex;gap:8px;margin-bottom:16px">
          <button class="btn" data-action="fav" data-id="${p.id}" aria-pressed="${saved}">${saved ? 'Saved ✓' : 'Save'}</button>
          ${p.can_edit ? `<a class="btn" href="#/dashboard/listings" >Manage</a>` : ''}
        </div>
        ${closed ? '' : `<form data-form="inquiry" data-id="${p.id}" novalidate>
          <div class="form-error" role="alert"></div>
          ${field('name', 'Your name', state.user?.name || '', { autocomplete: 'name' })}
          ${field('email', 'Email', state.user?.email || '', { type: 'email', autocomplete: 'email' })}
          <div class="field"><label for="f-message">Message</label><textarea name="message" id="f-message">I'm interested in ${esc(p.title)}. Is it still available?</textarea><span class="err" data-err="message"></span></div>
          <button class="btn primary" type="submit" style="width:100%">Send message</button></form>`}
      </div></aside>
    </div></div>`;
}

async function savedPage() {
  if (!state.user) { toast('Sign in to see your saved properties.'); return go('#/login'); }
  app.innerHTML = '<div class="wrap" style="padding:32px 20px 56px"><h1 style="margin-bottom:18px">Saved properties</h1><div id="results" class="grid"></div></div>';
  try {
    const items = await api('/favorites');
    $('#results').innerHTML = items.length ? items.map(card).join('')
      : '<div class="state"><h3>Nothing saved yet</h3><p>Tap the heart on any listing to keep it here.</p><a class="btn primary" href="#/">Browse properties</a></div>';
  } catch (err) { $('#results').innerHTML = `<div class="state"><h3>${esc(err.message)}</h3></div>`; }
}

/* ---------- dashboard ---------- */
const dash = { listings: { q: '', status: '', page: 1 }, users: { q: '', role: '' } };
let dashReq = 0;
const dashBody = () => $('#dash-body');

async function dashboardPage(tab = 'overview') {
  if (!state.user) { toast('Sign in to continue.'); return go('#/login'); }
  if (!isStaff()) { toast("You don't have access to the dashboard.", true); return go('#/'); }
  const tabs = [['overview', 'Overview'], ['listings', 'Listings'], ['inquiries', 'Inquiries'], ...(isAdmin() ? [['users', 'Users']] : [])];
  if (!tabs.some((t) => t[0] === tab)) tab = 'overview';
  app.innerHTML = `<div class="wrap dash">
    <nav class="dash-nav" aria-label="Dashboard">
      <div class="scope">${isAdmin() ? 'Admin · all listings' : 'Agent · your listings'}</div>
      ${tabs.map(([k, l]) => `<a href="#/dashboard/${k}"${k === tab ? ' aria-current="page"' : ''}>${l}</a>`).join('')}
    </nav><section id="dash-body"></section></div>`;
  dashBody().innerHTML = '<p class="muted">Loading…</p>';
  try { await ({ overview: dashOverview, listings: dashListings, inquiries: dashInquiries, users: dashUsers })[tab](); }
  catch (err) { dashBody().innerHTML = `<div class="state"><h3>${esc(err.message)}</h3></div>`; }
}

async function dashOverview() {
  const s = await api('/dashboard/stats');
  const L = s.listings;
  const colors = { active: '#2d7a46', pending: '#e3a52b', sold: '#6b7479', rented: '#9aa4a8', draft: '#7a63b3' };
  const mix = Object.keys(colors).filter((k) => L[k]);
  dashBody().innerHTML = `<div class="dash-head"><h1>Overview</h1><button class="btn primary" data-action="new-listing">New listing</button></div>
    <div class="tiles">
      <div class="tile"><b>${L.total}</b><span>Total listings</span></div>
      <div class="tile"><b>${L.active}</b><span>Active now</span></div>
      <div class="tile"><b>${s.inquiries}</b><span>Inquiries received</span></div>
      <div class="tile"><b>${fmt.format(s.active_value)}</b><span>Active for sale</span></div>
      ${s.users ? `<div class="tile"><b>${s.users.total}</b><span>Users (${s.users.agent} agents)</span></div>` : ''}
    </div>
    <div class="panel" style="margin-bottom:22px"><h2>Listings by status</h2>
      ${L.total ? `<div class="mix" role="img" aria-label="Listings by status">${mix.map((k) => `<i style="width:${L[k] / L.total * 100}%;background:${colors[k]}"></i>`).join('')}</div>
      <div class="legend">${Object.keys(colors).map((k) => `<span style="--c:${colors[k]}">${STATUSES[k]} ${L[k]}</span>`).join('')}</div>` : '<p class="muted">No listings yet. Create your first one to get started.</p>'}
    </div>
    <h2 style="font-size:1.2rem;margin-bottom:10px">Latest inquiries</h2>
    <div class="table-wrap">${s.recent.length ? `<ul class="recent">${s.recent.map((r) => `<li><strong>${esc(r.name)}</strong> asked about <a href="#/property/${r.property_id}">${esc(r.property_title)}</a> <span class="muted">· ${date(r.created_at)}</span><br><span class="muted">${esc(r.message.slice(0, 140))}${r.message.length > 140 ? '…' : ''}</span></li>`).join('')}</ul>` : '<p class="muted" style="padding:18px">No inquiries yet.</p>'}</div>`;
}

async function dashListings() {
  const f = dash.listings;
  dashBody().innerHTML = `<div class="dash-head"><h1>Listings</h1><button class="btn primary" data-action="new-listing">New listing</button></div>
    <div class="toolbar">
      <input type="search" data-dfilter="q" value="${esc(f.q)}" placeholder="Search title, address or city" aria-label="Search listings">
      <select data-dfilter="status" aria-label="Filter by status"><option value="">All statuses</option>${Object.entries(STATUSES).map(([k, v]) => `<option value="${k}"${f.status === k ? ' selected' : ''}>${v}</option>`).join('')}</select>
    </div><div id="dl-table"></div><nav id="dl-pager" class="pager" aria-label="Pages"></nav>`;
  await loadDashListings();
}

async function loadDashListings() {
  const box = $('#dl-table'); if (!box) return;
  const id = ++dashReq;
  const f = dash.listings;
  const qs = new URLSearchParams({ manage: 1, limit: 10, page: f.page });
  if (f.q) qs.set('q', f.q);
  if (f.status) qs.set('status', f.status);
  try {
    const d = await api('/properties?' + qs);
    if (id !== dashReq) return;
    box.innerHTML = d.items.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Property</th><th>Price</th><th>Status</th>${isAdmin() ? '<th>Agent</th>' : ''}<th><span class="sr">Actions</span></th></tr></thead><tbody>
      ${d.items.map((p) => `<tr>
        <td><div class="cell-prop">${imgTag(p)}<div><strong>${esc(p.title)}</strong><span>${esc(p.address)}, ${esc(p.city)}</span></div></div></td>
        <td>${moneyText(p.price, p.listing_type)}</td><td>${badge(p.status)}</td>${isAdmin() ? `<td>${esc(p.agent_name || '—')}</td>` : ''}
        <td class="actions"><a class="btn sm" href="#/property/${p.id}">View</a><button class="btn sm" data-action="edit-listing" data-id="${p.id}">Edit</button><button class="btn sm danger" data-action="delete-listing" data-id="${p.id}" data-title="${esc(p.title)}">Delete</button></td></tr>`).join('')}
      </tbody></table></div>`
      : `<div class="state"><h3>${f.q || f.status ? 'No listings match' : 'No listings yet'}</h3><p>${f.q || f.status ? 'Try a different search or status.' : 'Create your first listing to see it here.'}</p>${f.q || f.status ? '' : '<button class="btn primary" data-action="new-listing">New listing</button>'}</div>`;
    $('#dl-pager').innerHTML = d.pages > 1
      ? `<button class="btn" data-action="dpage" data-page="${d.page - 1}" ${d.page <= 1 ? 'disabled' : ''}>Previous</button><span>Page ${d.page} of ${d.pages}</span><button class="btn" data-action="dpage" data-page="${d.page + 1}" ${d.page >= d.pages ? 'disabled' : ''}>Next</button>` : '';
  } catch (err) { box.innerHTML = `<div class="state"><h3>${esc(err.message)}</h3></div>`; }
}
const loadDashSoon = debounce(loadDashListings, 300);

async function listingForm(id) {
  let p = { title: '', description: '', price: '', listing_type: 'sale', type: 'house', status: 'active', bedrooms: 2, bathrooms: 1, area_sqft: '', address: '', city: '', state: '', image_url: '', featured: false, agent_id: '' };
  let agents = [];
  try {
    if (id) p = { ...p, ...(await api('/properties/' + id)) };
    if (isAdmin()) agents = (await api('/admin/users')).filter((u) => u.role !== 'user');
  } catch (err) { return toast(err.message, true); }
  openModal(`<h2>${id ? 'Edit listing' : 'New listing'}</h2>
    <form data-form="listing" data-id="${id || ''}" novalidate>
      <div class="form-error" role="alert"></div>
      ${field('title', 'Title', p.title, { placeholder: 'e.g. Sunlit craftsman with a deep porch' })}
      <div class="row3">${select('listing_type', 'For', { sale: 'Sale', rent: 'Rent' }, p.listing_type)}${select('type', 'Property type', TYPES, p.type)}${select('status', 'Status', STATUSES, p.status)}</div>
      <div class="row2">${field('price', p.listing_type === 'rent' ? 'Price (USD per month)' : 'Price (USD)', p.price, { type: 'number', min: 0 })}${field('area_sqft', 'Area (sqft)', p.area_sqft ?? '', { type: 'number', min: 0 })}</div>
      <div class="row2">${field('bedrooms', 'Bedrooms', p.bedrooms, { type: 'number', min: 0 })}${field('bathrooms', 'Bathrooms', p.bathrooms, { type: 'number', min: 0, step: 0.5 })}</div>
      ${field('address', 'Street address', p.address)}
      <div class="row2">${field('city', 'City', p.city)}${field('state', 'State / region', p.state)}</div>
      ${field('image_url', 'Photo link (optional)', p.image_url || '', { type: 'url', placeholder: 'https://…', hint: 'Leave blank to show an illustration.' })}
      <div class="field"><label for="f-description">Description</label><textarea name="description" id="f-description">${esc(p.description)}</textarea><span class="err" data-err="description"></span></div>
      ${isAdmin() ? select('agent_id', 'Listing agent', Object.fromEntries(agents.map((a) => [a.id, `${a.name} (${a.role})`])), p.agent_id || state.user.id) : ''}
      <label class="check"><input type="checkbox" name="featured" ${p.featured ? 'checked' : ''}> Feature this listing on the browse page</label>
      <div class="modal-actions"><button type="button" class="btn" data-action="close-modal">Cancel</button><button class="btn primary" type="submit">${id ? 'Save changes' : 'Create listing'}</button></div>
    </form>`);
}

async function dashInquiries() {
  const rows = await api('/inquiries');
  dashBody().innerHTML = `<div class="dash-head"><h1>Inquiries</h1></div>
    <div class="table-wrap">${rows.length ? rows.map((i) => `<article class="inq">
      <header><strong>${esc(i.name)} · <a href="mailto:${esc(i.email)}">${esc(i.email)}</a></strong><span class="muted">${date(i.created_at)}</span></header>
      <div class="muted">About <a href="#/property/${i.property_id}">${esc(i.property_title)}</a></div>
      <p>${esc(i.message)}</p>
      <a class="btn sm primary" href="mailto:${esc(i.email)}?subject=${encodeURIComponent('Re: ' + i.property_title)}">Reply by email</a>
      <button class="btn sm danger" data-action="delete-inquiry" data-id="${i.id}">Delete</button></article>`).join('')
      : '<div class="state" style="border:0"><h3>No inquiries yet</h3><p>Messages from interested buyers and renters will show up here.</p></div>'}</div>`;
}

async function dashUsers() {
  const f = dash.users;
  dashBody().innerHTML = `<div class="dash-head"><h1>Users</h1><button class="btn primary" data-action="new-user">Add user</button></div>
    <div class="toolbar">
      <input type="search" data-ufilter="q" value="${esc(f.q)}" placeholder="Search name or email" aria-label="Search users">
      <select data-ufilter="role" aria-label="Filter by role"><option value="">All roles</option>${Object.entries(ROLES).map(([k, v]) => `<option value="${k}"${f.role === k ? ' selected' : ''}>${v}</option>`).join('')}</select>
    </div><div id="u-table"></div>`;
  await loadUsers();
}
async function loadUsers() {
  const box = $('#u-table'); if (!box) return;
  const f = dash.users;
  const qs = new URLSearchParams();
  if (f.q) qs.set('q', f.q); if (f.role) qs.set('role', f.role);
  try {
    const users = await api('/admin/users?' + qs);
    box.innerHTML = users.length ? `<div class="table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Listings</th><th>Joined</th><th></th></tr></thead><tbody>
      ${users.map((u) => `<tr><td><strong>${esc(u.name)}</strong></td><td>${esc(u.email)}</td>
        <td><select data-role-select="${u.id}" aria-label="Role for ${esc(u.name)}" ${u.id === state.user.id ? 'disabled' : ''}>${Object.entries(ROLES).map(([k, v]) => `<option value="${k}"${u.role === k ? ' selected' : ''}>${v}</option>`).join('')}</select></td>
        <td>${u.listings}</td><td>${date(u.created_at)}</td>
        <td class="actions">${u.id === state.user.id ? '<span class="muted">You</span>' : `<button class="btn sm danger" data-action="delete-user" data-id="${u.id}" data-name="${esc(u.name)}">Delete</button>`}</td></tr>`).join('')}
      </tbody></table></div>` : '<div class="state"><h3>No users match</h3></div>';
  } catch (err) { box.innerHTML = `<div class="state"><h3>${esc(err.message)}</h3></div>`; }
}
const loadUsersSoon = debounce(loadUsers, 300);

function userForm() {
  openModal(`<h2>Add user</h2><form data-form="user" novalidate><div class="form-error" role="alert"></div>
    ${field('name', 'Full name')}${field('email', 'Email', '', { type: 'email' })}${field('password', 'Temporary password', '', { type: 'password', hint: 'At least 8 characters.' })}
    ${select('role', 'Role', ROLES, 'agent')}
    <div class="modal-actions"><button type="button" class="btn" data-action="close-modal">Cancel</button><button class="btn primary" type="submit">Add user</button></div></form>`);
}

/* ---------- router ---------- */
async function route() {
  document.title = 'Haven Realty';
  const parts = (location.hash.replace(/^#/, '') || '/').split('/');
  const [, a, b] = parts;
  renderTopbar();
  window.scrollTo(0, 0);
  if (!a) return listingsPage();
  if (a === 'property') return propertyPage(b);
  if (a === 'saved') return savedPage();
  if (a === 'login' || a === 'register') {
    if (state.user) return go('#/');
    return authPage(a);
  }
  if (a === 'dashboard') return dashboardPage(b);
  app.innerHTML = '<div class="wrap"><div class="state" style="margin-top:40px"><h3>Page not found</h3><a class="btn primary" href="#/">Back to listings</a></div></div>';
}
window.addEventListener('hashchange', route);

/* ---------- events ---------- */
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.filter) { filters[t.dataset.filter] = t.value; filters.page = 1; loadSoon(); }
  else if (t.dataset.dfilter) { dash.listings[t.dataset.dfilter] = t.value; dash.listings.page = 1; loadDashSoon(); }
  else if (t.dataset.ufilter) { dash.users[t.dataset.ufilter] = t.value; loadUsersSoon(); }
});

document.addEventListener('change', async (e) => {
  const sel = e.target.closest('[data-role-select]');
  if (!sel) return;
  try {
    await api('/admin/users/' + sel.dataset.roleSelect, { method: 'PATCH', body: { role: sel.value } });
    toast('Role updated.');
  } catch (err) { toast(err.message, true); loadUsers(); }
});

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const { action, id } = el.dataset;
  switch (action) {
    case 'seg':
      filters.listing_type = el.dataset.value; filters.page = 1;
      $$('[data-action=seg]').forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
      loadResults(); break;
    case 'reset-filters':
      Object.assign(filters, { q: '', listing_type: '', type: '', city: '', min_price: '', max_price: '', beds: '', baths: '', sort: 'featured', page: 1 });
      listingsPage(); break;
    case 'page': filters.page = +el.dataset.page; loadResults(); $('#results').scrollIntoView({ behavior: 'smooth', block: 'start' }); break;
    case 'dpage': dash.listings.page = +el.dataset.page; loadDashListings(); break;
    case 'retry': loadResults(); break;
    case 'close-modal': closeModal(); break;
    case 'logout':
      clearSession(); renderTopbar(); toast('Signed out.'); go('#/'); break;
    case 'fav': {
      if (!state.user) { toast('Sign in to save properties.'); return go('#/login'); }
      const pid = +id; const was = state.favs.has(pid);
      try {
        await api('/favorites/' + pid, { method: was ? 'DELETE' : 'PUT' });
        was ? state.favs.delete(pid) : state.favs.add(pid);
        if (location.hash === '#/saved' && was) { el.closest('.card').remove(); if (!$('#results .card')) savedPage(); break; }
        $$(`[data-action=fav][data-id="${pid}"]`).forEach((b) => {
          b.setAttribute('aria-pressed', String(!was));
          if (b.classList.contains('fav')) { b.classList.toggle('on', !was); b.setAttribute('aria-label', was ? 'Save this property' : 'Remove from saved'); }
          else b.textContent = was ? 'Save' : 'Saved ✓';
        });
        toast(was ? 'Removed from saved.' : 'Saved.');
      } catch (err) { toast(err.message, true); }
      break;
    }
    case 'new-listing': listingForm(); break;
    case 'edit-listing': listingForm(id); break;
    case 'delete-listing':
      if (await confirmBox('Delete this listing?', `"${el.dataset.title}" and its inquiries will be permanently removed.`)) {
        try { await api('/properties/' + id, { method: 'DELETE' }); toast('Listing deleted.'); route(); } catch (err) { toast(err.message, true); }
      } break;
    case 'delete-inquiry':
      if (await confirmBox('Delete this inquiry?', 'This cannot be undone.')) {
        try { await api('/inquiries/' + id, { method: 'DELETE' }); toast('Inquiry deleted.'); route(); } catch (err) { toast(err.message, true); }
      } break;
    case 'new-user': userForm(); break;
    case 'delete-user':
      if (await confirmBox('Delete this user?', `${el.dataset.name} will lose access. Their listings stay but become unassigned.`)) {
        try { await api('/admin/users/' + id, { method: 'DELETE' }); toast('User deleted.'); loadUsers(); } catch (err) { toast(err.message, true); }
      } break;
  }
});

document.addEventListener('submit', (e) => {
  const form = e.target.closest('form[data-form]');
  if (!form) return;
  e.preventDefault();
  const fd = Object.fromEntries(new FormData(form));
  const kind = form.dataset.form;

  submitting(form, async () => {
    if (kind === 'login' || kind === 'register') {
      const data = await api('/auth/' + kind, { method: 'POST', body: fd });
      setSession(data); await loadFavs();
      toast(kind === 'login' ? `Welcome back, ${data.user.name.split(' ')[0]}.` : 'Account created.');
      go(isStaff() ? '#/dashboard/overview' : '#/');
    } else if (kind === 'inquiry') {
      await api(`/properties/${form.dataset.id}/inquiries`, { method: 'POST', body: fd });
      form.innerHTML = '<div class="notice" style="background:#dff0e4">Message sent. The agent will reply by email.</div>';
    } else if (kind === 'listing') {
      const id = form.dataset.id;
      const body = { ...fd, featured: form.elements.featured.checked };
      await api(id ? '/properties/' + id : '/properties', { method: id ? 'PUT' : 'POST', body });
      closeModal(); toast(id ? 'Changes saved.' : 'Listing created.'); route();
    } else if (kind === 'user') {
      await api('/admin/users', { method: 'POST', body: fd });
      closeModal(); toast('User added.'); loadUsers();
    }
  });
});

/* ---------- boot ---------- */
(async function init() {
  if (state.token) {
    try { state.user = (await api('/auth/me')).user; await loadFavs(); } catch { clearSession(); }
  }
  route();
})();
})();
