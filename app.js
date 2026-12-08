/* Office Stock — app (v2)
   Data lives in Google Sheets via Apps Script (see google-apps-script/Code.gs).
   Status, run-out estimates and buy suggestions are calculated here. */
'use strict';

const CFG = window.STOCK_CONFIG || window.STOK_CONFIG || {};
const DEMO = !CFG.sheetsUrl;
const KEY = DEMO ? 'officestock-demo' : 'officestock';
const DB_KEY = 'officestock-demo-db';
const REF = (window.STOCK_REFERENCE || []).map(([name, category, unit, monthly]) => ({ name, category, unit, monthly }));
const CATEGORIES = ['Cleaning', 'Kitchen', 'Health', 'Office', 'Other'];
const STATUS = {
  buy: { label: 'Buy now', short: 'Buy', cls: 'buy', order: 0 },
  low: { label: 'Running low', short: 'Low', cls: 'low', order: 1 },
  unknown: { label: 'Not checked', short: 'Not checked', cls: 'unknown', order: 2 },
  ok: { label: 'In stock', short: 'OK', cls: 'ok', order: 3 },
};

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
const esc = (s) =>
  String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const has = (v) => v !== null && v !== undefined && v !== '' && !isNaN(Number(v));
const n1 = (v) => (has(v) ? Number(v).toLocaleString('en-US', { maximumFractionDigits: 1 }) : '–');
const rp = (v) => 'Rp ' + Math.round(Number(v) || 0).toLocaleString('id-ID');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function fdate(s, year) {
  if (!s) return '–';
  const [y, m, d] = s.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}${year ? ' ' + y : ''}`;
}
function daysBetween(a, b) {
  return (Date.parse(b + 'T00:00:00') - Date.parse(a + 'T00:00:00')) / 86400000;
}
function ago(s) {
  if (!s) return 'never';
  const d = Math.round(daysBetween(s, today()));
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  return `${d} days ago`;
}
function runsOut(weeks) {
  if (weeks === null) return '';
  const days = Math.round(weeks * 7);
  if (days < 1) return 'runs out today';
  if (days < 14) return `~${days} day${days === 1 ? '' : 's'} left`;
  return `~${Math.round(weeks)} weeks left`;
}
const unitOf = (item) => esc(item.unit || '');
async function hashPassword(id, pw) {
  const data = new TextEncoder().encode(String(id).trim().toLowerCase() + ':' + pw);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.hidden = true), 2600);
}
const ICONS = {
  home: '<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-6h4v6"/>',
  check: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M9 8.5l2 2 4-4"/><path d="M9 14.5h6M9 17.5h4"/>',
  cart: '<path d="M3 4h2.2l2.3 11a2 2 0 002 1.6h7.6a2 2 0 002-1.5L21 8H6.1"/><circle cx="10" cy="20.2" r="1.3"/><circle cx="17" cy="20.2" r="1.3"/>',
  box: '<path d="M3 7.5l9-4.5 9 4.5-9 4.5-9-4.5z"/><path d="M3 7.5v9l9 4.5 9-4.5v-9"/><path d="M12 12v9"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.4M12 18.8v2.4M4.2 7.5l2.1 1.2M17.7 15.3l2.1 1.2M4.2 16.5l2.1-1.2M17.7 8.7l2.1-1.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  refresh: '<path d="M20 12a8 8 0 11-2.4-5.7L20 8.5"/><path d="M20 3.5v5h-5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  tick: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  alert: '<path d="M12 3l9.5 16.5h-19L12 3z"/><path d="M12 10v4M12 17h.01"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  spray: '<path d="M9 10h6v10a1 1 0 01-1 1h-4a1 1 0 01-1-1V10z"/><path d="M10 10V7h4v3M12 7V4h3M18 5h2M18 8h2M18 2.5h2"/>',
  cup: '<path d="M4 9h13v5a5 5 0 01-5 5H9a5 5 0 01-5-5V9z"/><path d="M17 10h1.5a2.5 2.5 0 010 5H17M8 3v3M12 3v3"/>',
  med: '<rect x="3.5" y="6" width="17" height="14" rx="2.5"/><path d="M9 6V4h6v2M12 10v6M9 13h6"/>',
  clip: '<path d="M8 12.5l6.5-6.5a3 3 0 014.2 4.2l-8 8a5 5 0 01-7-7L11 4"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  print: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  building: '<path d="M4 21V5a1 1 0 011-1h9a1 1 0 011 1v16"/><path d="M15 10h4a1 1 0 011 1v10M3 21h18M8 8h3M8 12h3M8 16h3"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  out: '<path d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3"/><path d="M10 16l-4-4 4-4M6 12h10"/>',
};
const icon = (name) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;

/* ------------------------------------------------------------------ */
/* Local state                                                        */
/* ------------------------------------------------------------------ */

const EMPTY = () => ({ items: [], checks: [], purchases: [], users: [], settings: {}, offices: null });
const S = {
  session: null, // { id, name, hash }
  data: EMPTY(),
  outbox: [],
  lastSync: null,
  draft: null, // { date, values: { itemId: qty } }
  shop: null, // { startedAt, office, list: [{ itemId, qty, done }] }
  theme: 'system',
  office: null, // office being viewed
  drafts: {}, // stock-check drafts per office
};
// The stock-check draft of the office being viewed
Object.defineProperty(S, 'draft', {
  get() {
    return (S.drafts || {})[curOffice().id] || null;
  },
  set(v) {
    S.drafts = S.drafts || {};
    if (v) S.drafts[curOffice().id] = v;
    else delete S.drafts[curOffice().id];
  },
});
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    delete saved.draft;
    Object.assign(S, saved);
  } catch (e) {}
  S.data = Object.assign(EMPTY(), S.data || {});
}
function save() {
  try {
    const { session, data, outbox, lastSync, drafts, shop, theme, office } = S;
    localStorage.setItem(KEY, JSON.stringify({ session, data, outbox, lastSync, drafts, shop, theme, office }));
  } catch (e) {}
}

/* ------------------------------------------------------------------ */
/* Theme                                                              */
/* ------------------------------------------------------------------ */

const darkMQ = window.matchMedia('(prefers-color-scheme: dark)');
const isDark = () => S.theme === 'dark' || (S.theme === 'system' && darkMQ.matches);
function applyTheme() {
  document.documentElement.dataset.theme = isDark() ? 'dark' : 'light';
  const m = $('meta[name="theme-color"]');
  if (m) m.content = isDark() ? '#121a29' : '#f4f7fc';
}
if (darkMQ.addEventListener) darkMQ.addEventListener('change', () => render());

/* ------------------------------------------------------------------ */
/* Server (Apps Script) and demo server                               */
/* ------------------------------------------------------------------ */

const SERVER_VERSION = 6;
let lastError = '';

async function api(action, payload = {}) {
  const body = Object.assign({ action }, payload);
  if (S.session && !body.auth) body.auth = { id: S.session.id, hash: S.session.hash };
  if (DEMO) return demoApi(JSON.parse(JSON.stringify(body)));
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45000);
  let res;
  try {
    res = await fetch(CFG.sheetsUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (e) {
    lastError = e.name === 'AbortError' ? 'The server took longer than 45 seconds to answer.' : 'Could not reach the server (' + e.message + ').';
    throw new Error(lastError);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    lastError = 'Server answered HTTP ' + res.status + '.';
    throw new Error(lastError);
  }
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch (e) {
    // Apps Script sends an HTML page when the script itself fails or is not deployed for "Anyone"
    const m = text.match(/<title>([^<]*)<\/title>/i) || text.match(/>([^<>]{10,160})</);
    lastError = 'The script did not answer with data' + (m ? ': ' + m[1].trim() : '.') + ' Check the deployment (Execute as: Me, Who has access: Anyone).';
    throw new Error(lastError);
  }
}

function demoDb() {
  try {
    const db = JSON.parse(localStorage.getItem(DB_KEY));
    if (db && db.items) return db;
  } catch (e) {}
  return demoSeed();
}
function demoSeed() {
  // A sample taken from the reference list, with made-up counts
  const rows = [
    ['Tissue', 'Cleaning', 'pack', 3, 10, 12000, 'Storage shelf', 'Minimarket', 6, 2],
    ['Stella small toilet spray (Kenanga)', 'Cleaning', 'can', 3, 8, 14000, 'Storage shelf', 'Minimarket', 7, 5],
    ['Stella Auto Refill (Royal Kenanga)', 'Cleaning', 'refill', 2, 4, 32000, 'Storage shelf', 'Minimarket', 3, 2],
    ['Harpic', 'Cleaning', 'bottle', 1, 2, 22000, 'Bathroom cabinet', 'Minimarket', 2, 2],
    ['Vixal', 'Cleaning', 'bottle', 1, 4, 18000, 'Bathroom cabinet', 'Minimarket', 3, 1],
    ['Sunlight dish soap (large)', 'Cleaning', 'pouch', 1, 2, 25000, 'Kitchen sink', 'Minimarket', 2, 1],
    ['Sponge', 'Cleaning', 'pack', 1, 2, 9000, 'Kitchen sink', 'Minimarket', 1, 1],
    ['Trash bags', 'Cleaning', 'pack', 1, 3, 11000, 'Storage shelf', 'Minimarket', 3, 3],
    ['Baygon', 'Cleaning', 'can', 1, 3, 38000, 'Storage shelf', 'Minimarket', 2, 2],
    ['Cooking oil 2 L', 'Kitchen', 'pouch', 1, 2, 36000, 'Kitchen cabinet', 'Minimarket', 2, 1],
    ['Tea bags', 'Kitchen', 'pack', 1, 3, 8000, 'Pantry', 'Minimarket', 2, 2],
    ['Nescafé', 'Kitchen', 'pack', 1, 3, 30000, 'Pantry', 'Minimarket', 3, 1],
    ['Sugar', 'Kitchen', 'kg', 1, 3, 17000, 'Pantry', 'Minimarket', 3, 2],
    ['Chili sauce', 'Kitchen', 'bottle', 1, 2, 15000, 'Pantry', 'Minimarket', 1, 1],
    ['Paracetamol', 'Health', 'strip', 2, 4, 5000, 'First aid box', 'Pharmacy', 4, 4],
    ['Insto', 'Health', 'bottle', 1, 2, 16000, 'First aid box', 'Pharmacy', 1, 1],
    ['Imboost', 'Health', 'strip', 1, 2, 45000, 'First aid box', 'Pharmacy', null, null],
  ];
  const d = new Date();
  const back = (n) => {
    const x = new Date(d.getTime() - n * 86400000);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  };
  const db = { items: [], checks: [], purchases: [], users: [] };
  rows.forEach((r, i) => {
    const id = 'i' + (i + 1);
    db.items.push({ office: 'ach', id, name: r[0], category: r[1], unit: r[2], minStock: r[3], idealStock: r[4], price: r[5], location: r[6], store: r[7], active: 'YES', updatedBy: 'Demo', updatedAt: '' });
    if (r[8] !== null) db.checks.push({ id: 'a' + i, date: back(11), itemId: id, itemName: r[0], qty: r[8], by: 'Demo', recordedAt: back(11) + 'T10:00:00Z' });
    if (r[9] !== null) db.checks.push({ id: 'b' + i, date: back(4), itemId: id, itemName: r[0], qty: r[9], by: 'Demo', recordedAt: back(4) + 'T10:00:00Z' });
  });
  db.purchases.push({ id: 'p1', date: back(7), itemId: 'i2', itemName: rows[1][0], qty: 4, total: 56000, by: 'Demo', store: 'Minimarket', note: '', recordedAt: back(7) + 'T10:00:00Z' });
  db.purchases.push({ id: 'p2', date: back(2), itemId: 'i1', itemName: rows[0][0], qty: 6, total: 72000, by: 'Demo', store: 'Minimarket', note: '', recordedAt: back(2) + 'T10:00:00Z' });
  return db;
}
async function demoApi(p) {
  await new Promise((r) => setTimeout(r, 200));
  const db = demoDb();
  const now = new Date().toISOString();
  const put = () => localStorage.setItem(DB_KEY, JSON.stringify(db));
  db.users.forEach((x, i) => (x.role = x.role || (i === 0 ? 'admin' : 'member')));
  const offs = (() => {
    try {
      const o = JSON.parse((db.settings || {}).offices || 'null');
      if (Array.isArray(o) && o.length) return o;
    } catch (e) {}
    return DEFAULT_OFFICES;
  })();
  const userOffs = (x) => (x.role === 'admin' ? offs.map((o) => o.id) : (String(x.offices || '').split(',').filter((id) => offs.some((o) => o.id === id)).length ? String(x.offices).split(',') : [offs[0].id]));
  const all = (me) => {
    const ok = (r) => !me || userOffs(me).includes(r.office || offs[0].id);
    return { items: db.items.filter(ok), checks: db.checks.filter(ok), purchases: db.purchases.filter(ok), users: db.users.map(({ hash, ...u }) => u), settings: db.settings || {}, offices: offs };
  };
  if (p.action === 'status') return { ok: true, hasUsers: db.users.length > 0 };
  if (p.action === 'setup') {
    if (db.users.length) return { ok: false, error: 'ALREADY_SET_UP' };
    db.users.push({ id: p.user.id.toLowerCase(), name: p.user.name, hash: p.user.hash, active: 'YES', createdAt: now });
    put();
    db.users[0].role = 'admin';
    return { ok: true, user: { id: p.user.id.toLowerCase(), name: p.user.name, role: 'admin' }, data: all() };
  }
  const u = db.users.find((x) => p.auth && x.id === String(p.auth.id).toLowerCase() && x.hash === p.auth.hash && x.active !== 'NO');
  if (!u) return { ok: false, error: 'AUTH' };
  if (p.action === 'saveSetting' && u.role !== 'admin') return { ok: false, error: 'ADMIN_ONLY' };
  const can = (office) => userOffs(u).includes(office || offs[0].id);
  if (p.action === 'saveItem' && !can(p.item.office)) return { ok: false, error: 'OTHER_OFFICE' };
  switch (p.action) {
    case 'login':
    case 'load':
      return { ok: true, user: { id: u.id, name: u.name, role: u.role, offices: userOffs(u) }, data: all(u) };
    case 'saveItem': {
      const it = Object.assign({}, p.item, { updatedBy: u.name, updatedAt: now });
      const i = db.items.findIndex((b) => b.id === it.id);
      if (i >= 0) db.items[i] = it;
      else db.items.push(it);
      break;
    }
    case 'addChecks':
      p.checks.forEach((c) => db.checks.some((x) => x.id === c.id) || db.checks.push(Object.assign({}, c, { by: u.name })));
      break;
    case 'addPurchases':
      p.purchases.forEach((c) => db.purchases.some((x) => x.id === c.id) || db.purchases.push(Object.assign({}, c, { by: u.name })));
      break;
    case 'saveSetting':
      db.settings = db.settings || {};
      db.settings[p.key] = p.value;
      break;
    case 'deleteCheck':
      db.checks = db.checks.filter((x) => x.id !== p.id);
      break;
    case 'deletePurchase':
      db.purchases = db.purchases.filter((x) => x.id !== p.id);
      break;
    case 'saveUser': {
      const t = p.target;
      const f = db.users.find((x) => x.id === t.id.toLowerCase());
      if (u.role !== 'admin' && t.id.toLowerCase() !== u.id) return { ok: false, error: 'ADMIN_ONLY' };
      if (f) {
        if (t.active === 'NO' && f.id === u.id) return { ok: false, error: 'CANNOT_DEACTIVATE_SELF' };
        if (u.role === 'admin' && f.id !== u.id && t.role) f.role = t.role;
        if (u.role === 'admin' && f.id !== u.id && t.offices !== undefined) f.offices = t.offices;
        f.name = t.name || f.name;
        f.active = t.active === 'NO' ? 'NO' : 'YES';
        if (t.hash) f.hash = t.hash;
      } else db.users.push({ id: t.id.toLowerCase(), name: t.name, hash: t.hash, active: 'YES', createdAt: now, role: t.role === 'admin' ? 'admin' : 'member', offices: t.offices || '' });
      break;
    }
    default:
      return { ok: false, error: 'UNKNOWN_ACTION' };
  }
  put();
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Sync                                                               */
/* ------------------------------------------------------------------ */

let syncing = false;
let syncError = '';

/** Apply a change locally right away, then send it to the spreadsheet. */
function send(action, payload, applyLocal) {
  applyLocal(S.data);
  S.outbox.push({ action, payload, id: uid() });
  save();
  render();
  flush();
}

const PERMANENT = ['ADMIN_ONLY', 'OTHER_OFFICE', 'MISSING_DATA', 'CANNOT_DEACTIVATE_SELF', 'UNKNOWN_ACTION', 'ALREADY_SET_UP', 'BAD_REQUEST'];
const ERR_TEXT = {
  ADMIN_ONLY: 'Only an admin can do that.',
  OTHER_OFFICE: 'That belongs to another office.',
  MISSING_DATA: 'Some required fields were empty.',
  CANNOT_DEACTIVATE_SELF: 'You cannot deactivate your own account.',
  BUSY: 'The spreadsheet is busy with another save. Retrying…',
};
const LABEL = { saveItem: 'item', addChecks: 'stock check', addPurchases: 'purchase', deleteCheck: 'deleted check', deletePurchase: 'deleted purchase', saveUser: 'account', saveSetting: 'setting' };
let retryTimer = null;
let loading = false;

function syncProblem(msg) {
  syncError = msg;
  renderSyncBar();
}

async function flush() {
  if (syncing || !S.session) return;
  syncing = true;
  clearTimeout(retryTimer);
  let retry = false;
  try {
    while (S.outbox.length) {
      const job = S.outbox[0];
      renderSyncBar();
      const res = await api(job.action, job.payload);
      if (!res.ok && res.error === 'AUTH') {
        syncing = false;
        return signOut('Session expired. Please sign in again.');
      }
      if (!res.ok && !PERMANENT.includes(res.error)) {
        // Temporary problem (busy, timeout, script error): keep the change and try again shortly
        lastError = ERR_TEXT[res.error] || String(res.error);
        syncProblem('Saving is slow — ' + lastError + ' Your change is kept and will be retried.');
        retry = true;
        break;
      }
      if (!res.ok) {
        const msg = `${LABEL[job.action] || 'Change'} not saved: ${ERR_TEXT[res.error] || res.error}`;
        lastError = msg;
        alertBox(msg);
      }
      const t = job.payload && job.payload.target;
      if (res.ok && job.action === 'saveUser' && t && t.hash && t.id === S.session.id) S.session.hash = t.hash;
      S.outbox.shift();
      save();
    }
    if (!retry) {
      syncError = '';
      syncing = false;
      await reload(true, true);
    }
  } catch (e) {
    syncProblem('Offline or unreachable — ' + e.message + ' Changes are kept and will be retried.');
    retry = true;
  } finally {
    syncing = false;
    renderSyncBar();
    if (retry) retryTimer = setTimeout(flush, 15000);
  }
}

async function reload(quiet, force) {
  if (!S.session) return;
  if (S.outbox.length) return flush();
  if (loading && !force) return;
  loading = true;
  try {
    const res = await api('load');
    if (!res.ok) {
      if (res.error === 'AUTH') return signOut('Session expired. Please sign in again.');
      lastError = String(res.error);
      throw new Error(lastError);
    }
    S.data = Object.assign(EMPTY(), res.data);
    S.session.name = res.user.name;
    S.session.role = res.user.role || 'admin'; // older backend without roles: everyone had full access
    S.session.offices = res.user.offices || null;
    S.lastSync = new Date().toISOString();
    syncError = !DEMO && (res.version || 0) < SERVER_VERSION ? 'The spreadsheet script (Code.gs) is an older version. Paste the new Code.gs and deploy a new version.' : '';
    save();
    render();
    if (!quiet) toast('Up to date');
  } catch (e) {
    syncProblem('Could not load — ' + e.message);
  } finally {
    loading = false;
  }
}

function alertBox(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  t.classList.add('err');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => {
    t.hidden = true;
    t.classList.remove('err');
  }, 8000);
}

async function testConnection() {
  const el = $('#conn-result');
  if (el) el.textContent = 'Testing…';
  const t0 = Date.now();
  try {
    const res = await api('load');
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    const v = res.version || 'old (no version)';
    if (el) el.innerHTML = res.ok ? `✓ Connected in ${secs}s · script version ${esc(v)}${(res.version || 0) < SERVER_VERSION ? ' — <b>please update Code.gs</b>' : ''} · role: ${esc(res.user.role || 'unknown')}` : `✕ Server answered: ${esc(res.error)} (${secs}s)`;
  } catch (e) {
    if (el) el.textContent = '✕ ' + e.message;
  }
}

/* ------------------------------------------------------------------ */
/* Stock maths                                                        */
/* ------------------------------------------------------------------ */

function after(p, c) {
  return p.date > c.date || (p.date === c.date && (p.recordedAt || '') > (c.recordedAt || ''));
}

function calc(item) {
  const checks = S.data.checks
    .filter((c) => c.itemId === item.id)
    .sort((a, b) => (a.date + (a.recordedAt || '')).localeCompare(b.date + (b.recordedAt || '')));
  const buys = S.data.purchases.filter((b) => b.itemId === item.id);
  const min = Number(item.minStock) || 0;
  const m = { item, checks, buys, stock: null, perWeek: null, weeks: null, status: 'unknown', toBuy: 0, cost: 0, last: null };
  if (!checks.length) return m;
  const last = checks[checks.length - 1];
  m.last = last;
  m.stock = (Number(last.qty) || 0) + buys.filter((b) => after(b, last)).reduce((s, b) => s + (Number(b.qty) || 0), 0);
  // Average use over (up to) the last 4 gaps between checks
  const first = checks[Math.max(0, checks.length - 5)];
  const days = daysBetween(first.date, last.date);
  if (first !== last && days > 0) {
    const bought = buys.filter((b) => after(b, first) && !after(b, last)).reduce((s, b) => s + (Number(b.qty) || 0), 0);
    m.perWeek = Math.max(0, (Number(first.qty) || 0) + bought - (Number(last.qty) || 0)) / (days / 7);
  }
  if (m.perWeek > 0) m.weeks = m.stock / m.perWeek;
  if (m.stock <= 0 || (m.weeks !== null && m.weeks < 1)) m.status = 'buy';
  else if (m.stock <= min || (m.weeks !== null && m.weeks < 2)) m.status = 'low';
  else m.status = 'ok';
  if (m.status === 'buy' || m.status === 'low') {
    // Buy up to the ideal stock, and at least enough for two weeks of use
    const ideal = has(item.idealStock) ? Number(item.idealStock) : min + 1;
    m.toBuy = Math.max(0, Math.ceil(Math.max(ideal, (m.perWeek || 0) * 2) - m.stock));
    m.cost = m.toBuy * (Number(item.price) || 0);
  }
  return m;
}

const isAdmin = () => !!S.session && S.session.role === 'admin';
const DEFAULT_OFFICES = [
  { id: 'ach', name: 'Atelier Creative House' },
  { id: 'ccs', name: 'Constella Creative Space' },
];
function offices() {
  if (Array.isArray(S.data.offices) && S.data.offices.length) return S.data.offices;
  try {
    const o = JSON.parse((S.data.settings || {}).offices || 'null');
    if (Array.isArray(o) && o.length) return o;
  } catch (e) {}
  return DEFAULT_OFFICES;
}
function myOffices() {
  const all = offices();
  if (isAdmin()) return all;
  const mine = (S.session && S.session.offices) || [];
  const r = all.filter((o) => mine.includes(o.id));
  return r.length ? r : [all[0]];
}
function curOffice() {
  const m = myOffices();
  return m.find((o) => o.id === S.office) || m[0];
}
const officeName = (id) => (offices().find((o) => o.id === id) || { name: id || '–' }).name;
const offOf = (x) => x.office || offices()[0].id;
/** Items, checks and purchases of the office being viewed */
function OD() {
  const id = curOffice().id;
  return {
    items: S.data.items.filter((i) => offOf(i) === id),
    checks: S.data.checks.filter((c) => offOf(c) === id),
    purchases: S.data.purchases.filter((p) => offOf(p) === id),
  };
}
const adm = (html) => (isAdmin() ? html : '');
const activeItems = () => OD().items.filter((i) => i.active !== 'NO');
const itemById = (id) => S.data.items.find((i) => i.id === id);
const lastCheckDate = () => OD().checks.reduce((mx, c) => (c.date > mx ? c.date : mx), '');
function allCalc() {
  return activeItems()
    .map(calc)
    .sort((a, b) => STATUS[a.status].order - STATUS[b.status].order || (a.weeks ?? 99) - (b.weeks ?? 99) || a.item.name.localeCompare(b.item.name));
}

/* ------------------------------------------------------------------ */
/* Rendering                                                          */
/* ------------------------------------------------------------------ */

let view = 'home';
let query = '';
let catFilter = 'All';
let showOk = false;
let checkQuery = '';
let shopOpen = false;
let fabOpen = false;

const NAV = [
  ['home', 'Overview', 'home'],
  ['check', 'Check stock', 'check'],
  ['shop', 'Shopping', 'cart'],
  ['items', 'Items', 'box'],
  ['settings', 'Settings', 'gear'],
];
const SHORT = { home: 'Overview', check: 'Check', shop: 'Shopping', items: 'Items', settings: 'Settings' };

function render() {
  applyTheme();
  const app = $('#app');
  if (!S.session) return renderLogin(app);
  if (S.shop && shopOpen) return renderShopping(app);
  // Don't redraw the check list while someone is typing a number
  const a = document.activeElement;
  if (view === 'check' && a && a.classList && a.classList.contains('qty-input') && $('#app .check-page')) return renderSyncBar();
  const pages = { home: pageHome, check: pageCheck, shop: pageShop, items: pageItems, settings: pageSettings };
  const title = NAV.find((n) => n[0] === view)[1];
  app.innerHTML = `
  <div class="frame">
    <aside class="rail">
      <button class="rail-logo" data-view="home" title="Office Stock"><img src="./icons/icon-192.png" alt="Office Stock"></button>
      <nav class="rail-nav">${NAV.map(([k, l, ic]) => `<button class="${view === k ? 'on' : ''}" data-view="${k}" title="${l}" aria-label="${l}">${icon(ic)}${k === 'home' ? badgeCount() : ''}<span class="tip">${l}</span></button>`).join('')}</nav>
      <div class="rail-foot">
        <button data-act="toggleTheme" title="${isDark() ? 'Light mode' : 'Dark mode'}">${icon(isDark() ? 'sun' : 'moon')}<span class="tip">${isDark() ? 'Light mode' : 'Dark mode'}</span></button>
        <button data-act="signOut" title="Sign out">${icon('out')}<span class="tip">Sign out</span></button>
      </div>
    </aside>
    <div class="main-col">
      <header class="topbar ${view === 'home' ? 'tall' : ''}">
        <div class="tb-left">
          <div class="tb-kicker">${officeChip()}${DEMO ? '<em class="demo-tag">Demo</em>' : ''}</div>
          <h1>${esc(title)}</h1>
          <small class="tb-sub">${topSub()}</small>
        </div>
        <div class="tb-actions">
          <button class="btn ghost desk" data-act="startCheck">${icon('check')}Check stock</button>
          <button class="btn ghost desk" data-act="newPurchase">${icon('cart')}Record purchase</button>
          <button class="btn primary desk" data-act="newItem">${icon('plus')}Add item</button>
          <button class="icon-btn" data-act="refresh" title="Refresh">${icon('refresh')}</button>
          <button class="icon-btn mob" data-act="toggleTheme" title="Light / dark">${icon(isDark() ? 'sun' : 'moon')}</button>
          <button class="avatar-btn" data-view="settings" title="${esc(S.session.name)} · Settings"><span class="avatar">${esc((S.session.name || '?')[0])}</span><span class="desk-name"><b>${esc(S.session.name)}</b><small>${isAdmin() ? 'Admin' : 'Member'} · @${esc(S.session.id)}</small></span></button>
        </div>
      </header>
      <div id="syncbar"></div>
      ${S.shop ? `<button class="resume" data-act="openShop">${icon('cart')}<span><b>Shopping in progress</b> · ${S.shop.list.filter((x) => x.done).length} of ${S.shop.list.length} in cart</span><em>Resume</em></button>` : ''}
      <main class="content view-${view}">${pages[view]()}</main>
    </div>
    <nav class="bottom-nav">
      ${navBtn('home')}${navBtn('check')}
      <span class="nav-gap"></span>
      ${navBtn('shop')}${navBtn('items')}
      ${fab()}
    </nav>
  </div>`;
  renderSyncBar();
}

function userOfficeIds(u) {
  const ids = offices().map((o) => o.id);
  const mine = String(u.offices || '').split(',').filter((x) => ids.includes(x));
  return mine.length ? mine : [ids[0]];
}
function officeChip() {
  const many = myOffices().length > 1;
  return `<button class="office-chip ${many ? '' : 'single'}" ${many ? 'data-act="pickOffice"' : 'disabled'} title="${many ? 'Switch office' : ''}">${icon('building')}<span>${esc(curOffice().name)}</span>${many ? icon('down') : ''}</button>`;
}
function pickOffice() {
  modal(
    'Switch office',
    `<div class="pick-list">${myOffices()
      .map((o) => {
        const n = S.data.items.filter((i) => offOf(i) === o.id && i.active !== 'NO').length;
        return `<button class="pick office-opt ${o.id === curOffice().id ? 'on' : ''}" data-office="${esc(o.id)}"><span class="ic-box">${icon('building')}</span><span class="pk-name">${esc(o.name)}</span><small>${n} item${n === 1 ? '' : 's'}</small>${o.id === curOffice().id ? icon('tick') : ''}</button>`;
      })
      .join('')}</div>
    ${isAdmin() ? `<button class="btn ghost block" data-act="manageOffices">${icon('edit')}Manage offices</button>` : ''}`
  );
}
function manageOffices() {
  const list = offices().map((o) => Object.assign({}, o));
  modal(
    'Offices',
    `<form id="f-off" class="form">
      <p class="hint">Rename offices or add a new one. Members only see the offices you give them in Settings → Team accounts.</p>
      ${list.map((o, i) => `<label class="field"><span>Office ${i + 1} <small>id: ${esc(o.id)}</small></span><input name="o_${esc(o.id)}" value="${esc(o.name)}" required maxlength="60"></label>`).join('')}
      <label class="field"><span>Add a new office</span><input name="newOffice" placeholder="Office name (optional)" maxlength="60"></label>
      <button class="btn primary block big" type="submit">Save offices</button>
    </form>`
  );
  $('#f-off').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    list.forEach((o) => (o.name = f['o_' + o.id].value.trim() || o.name));
    const nn = f.newOffice.value.trim();
    if (nn) {
      let id = nn.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'office';
      while (list.some((o) => o.id === id)) id += '-2';
      list.push({ id, name: nn });
    }
    const value = JSON.stringify(list);
    closeModal();
    send('saveSetting', { key: 'offices', value }, (d) => {
      d.settings = Object.assign({}, d.settings, { offices: value });
      d.offices = list;
    });
    toast('Offices saved');
  });
}

function navBtn(k) {
  const n = NAV.find((x) => x[0] === k);
  return `<button class="${view === k ? 'on' : ''}" data-view="${k}">${icon(n[2])}<span>${SHORT[k]}</span></button>`;
}
function badgeCount() {
  const n = allCalc().filter((m) => m.status === 'buy').length;
  return n ? `<em class="nav-badge">${n}</em>` : '';
}
function topSub() {
  const d = lastCheckDate();
  return `Last check: ${d ? fdate(d) + ' (' + ago(d) + ')' : 'never'}`;
}
function themeToggle() {
  return `<div class="seg" role="group" aria-label="Theme">${[
    ['light', 'Light'],
    ['dark', 'Dark'],
    ['system', 'Auto'],
  ]
    .map(([k, l]) => `<button class="${S.theme === k ? 'on' : ''}" data-theme-set="${k}">${l}</button>`)
    .join('')}</div>`;
}
function fab() {
  return `${fabOpen ? `<div class="fab-backdrop" data-act="fab"></div>
    <div class="fab-menu">
      <button data-act="startShop"><span class="fm-ic pink">${icon('list')}</span>Start shopping</button>
      <button data-act="startCheck"><span class="fm-ic blue">${icon('check')}</span>Check stock</button>
      <button data-act="newPurchase"><span class="fm-ic green">${icon('cart')}</span>Record purchase</button>
      <button data-act="newItem"><span class="fm-ic amber">${icon('box')}</span>Add item</button>
    </div>` : ''}
    <button class="fab ${fabOpen ? 'open' : ''}" data-act="fab" aria-label="Quick actions">${icon('plus')}</button>`;
}
function renderSyncBar() {
  const el = $('#syncbar');
  if (!el) return;
  const msg = syncError || (S.outbox.length ? `Saving ${S.outbox.length} change${S.outbox.length > 1 ? 's' : ''}…` : '');
  el.innerHTML = msg ? `<div class="syncbar ${syncError ? 'warn' : ''}">${esc(msg)}${syncError && S.outbox.length ? ` <button class="link" data-act="retryNow">Retry now</button>` : ''}</div>` : '';
}
const pill = (st) => `<span class="pill ${STATUS[st].cls}">${STATUS[st].short}</span>`;

/* ---------- Overview ---------- */

function filterBar(all) {
  const cats = ['All'].concat(CATEGORIES.filter((c) => all.some((m) => (m.item.category || 'Other') === c)));
  return `<div class="filter-bar">
    <label class="search">${icon('search')}<input type="search" placeholder="Search items" value="${esc(query)}" data-input="query"></label>
    <div class="chips">${cats.map((c) => `<button class="chip ${catFilter === c ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
  </div>`;
}
function filtered(all) {
  const q = query.trim().toLowerCase();
  return all.filter((m) => (catFilter === 'All' || (m.item.category || 'Other') === catFilter) && (!q || m.item.name.toLowerCase().includes(q)));
}

const CAT_ICON = { Cleaning: 'spray', Kitchen: 'cup', Health: 'med', Office: 'clip', Other: 'box' };

function pageHome() {
  const all = allCalc();
  if (!all.length) return emptyStart();
  const list = filtered(all);
  return `<div class="home-layout">
    <div class="home-main">
      ${mobileTiles(all)}
      ${deskHero(all)}
      ${categoryCards(all)}
      <section class="panel stock-panel" id="stock">
        <div class="panel-head"><h2>Stock</h2><span class="muted">${list.length} item${list.length === 1 ? '' : 's'}</span></div>
        ${filterBar(all)}
        ${stockTable(list)}
        ${stockGroups(list)}
      </section>
    </div>
    <aside class="home-side desk-only">
      ${shopPanel(all)}
      ${activityPanel()}
    </aside>
  </div>`;
}

function counts(all) {
  const c = (s) => all.filter((m) => m.status === s).length;
  const need = all.filter((m) => m.toBuy > 0);
  return { buy: c('buy'), low: c('low'), ok: c('ok'), unknown: c('unknown'), need: need.length, cost: need.reduce((s, m) => s + m.cost, 0) };
}
const shortRp = (v) => (v >= 1e6 ? 'Rp ' + (v / 1e6).toLocaleString('en-US', { maximumFractionDigits: 1 }) + 'M' : v >= 1e3 ? 'Rp ' + Math.round(v / 1e3) + 'k' : rp(v));

/* Phone: tiles over the blue header */
function mobileTiles(all) {
  const c = counts(all);
  const d = lastCheckDate();
  return `<section class="tiles mob-only">
    <button class="tile t-buy" data-jump="buy"><span class="tile-ic">${icon('alert')}</span><b>${c.buy}</b><small>Buy now</small></button>
    <button class="tile t-low" data-jump="low"><span class="tile-ic">${icon('clock')}</span><b>${c.low}</b><small>Running low</small></button>
    <button class="tile t-check" data-act="startCheck"><span class="tile-ic">${icon('check')}</span><b class="word">Check stock</b><small>${d ? ago(d) : 'not yet'}</small></button>
    <button class="tile t-shop" data-act="startShop"><span class="tile-ic">${icon('cart')}</span><b class="word">${S.shop ? 'Resume' : 'Shopping'}</b><small>${c.need} items · ${shortRp(c.cost)}</small></button>
  </section>`;
}

/* Desktop: big overview card + action cards */
function deskHero(all) {
  const c = counts(all);
  const total = all.length || 1;
  const seg = (k, n) => (n ? `<span class="seg-${k}" style="flex:${n}" title="${STATUS[k].label}: ${n}"></span>` : '');
  const d = lastCheckDate();
  return `<section class="hero-row desk-only">
    <div class="hero">
      <div class="hero-head"><h2>Stock overview</h2><span class="hero-chip">${all.length} item${all.length === 1 ? "" : "s"} tracked</span></div>
      <div class="hero-bar">${seg('buy', c.buy)}${seg('low', c.low)}${seg('unknown', c.unknown)}${seg('ok', c.ok)}</div>
      <div class="hero-legend"><span><i class="dot buy"></i>Buy now ${Math.round((c.buy / total) * 100)}%</span><span><i class="dot low"></i>Running low ${Math.round((c.low / total) * 100)}%</span><span><i class="dot ok"></i>In stock ${Math.round((c.ok / total) * 100)}%</span>${c.unknown ? `<span><i class="dot unknown"></i>Not checked ${c.unknown}</span>` : ''}</div>
      <div class="hero-stats">
        <button data-jump="buy"><small>Buy now</small><b>${c.buy}</b><span>items</span></button>
        <button class="raised" data-view="shop"><small>Est. shopping cost</small><b>${rp(c.cost)}</b><span>${c.need} items to buy</span></button>
        <button data-jump="low"><small>Running low</small><b>${c.low}</b><span>items</span></button>
      </div>
    </div>
    <div class="hero-actions">
      <button class="act-card blue" data-act="startCheck"><span class="ac-ic">${icon('check')}</span><span class="ac-txt"><b>Check stock</b><small>Last check ${d ? ago(d) : 'never'}</small></span><span class="ac-go">${icon('arrow')}</span></button>
      <button class="act-card pink" data-act="startShop"><span class="ac-ic">${icon('cart')}</span><span class="ac-txt"><b>${S.shop ? 'Resume shopping' : 'Start shopping'}</b><small>${c.need} items · ${rp(c.cost)}</small></span><span class="ac-go">${icon('arrow')}</span></button>
    </div>
  </section>`;
}

/* Desktop: one card per category */
function categoryCards(all) {
  const cats = CATEGORIES.filter((c) => all.some((m) => (m.item.category || 'Other') === c));
  return `<section class="cat-cards desk-only">${cats
    .map((cat) => {
      const ms = all.filter((m) => (m.item.category || 'Other') === cat);
      const ok = ms.filter((m) => m.status === 'ok').length;
      const need = ms.filter((m) => m.toBuy > 0).length;
      const pct = Math.round((ok / ms.length) * 100);
      return `<button class="cat-card ${catFilter === cat ? 'on' : ''}" data-cat="${esc(cat)}">
        <span class="cat-ic">${icon(CAT_ICON[cat] || 'box')}</span>
        <b>${esc(cat)}</b><small>${ms.length} items</small>
        <span class="cat-prog"><span>In stock</span><span>${pct}%</span></span>
        <span class="bar-track"><span style="width:${pct}%"></span></span>
        <span class="cat-foot"><span>${ok} / ${ms.length} OK</span>${need ? `<em class="tag pink">${need} to buy</em>` : '<em class="tag green">All good</em>'}</span>
      </button>`;
    })
    .join('')}</section>`;
}

function emptyStart() {
  return `<div class="empty big">
    <h2>No items yet</h2>
    <p>Add the supplies you want to track. Pick from the reference list or type your own.</p>
    <div class="row-gap center"><button class="btn primary" data-act="openRef">${icon('list')}Pick from reference list</button><button class="btn" data-act="newItem">${icon('plus')}Add item</button></div>
  </div>`;
}

/* Desktop: one readable table */
function stockTable(list) {
  if (!list.length) return '<div class="empty desk-only">No matching items.</div>';
  return `<div class="table-wrap desk-only"><table class="stock-table">
    <thead><tr><th>Item</th><th>Status</th><th class="num">In stock</th><th>Runs out</th><th class="num">To buy</th><th class="num">Est. cost</th></tr></thead>
    <tbody>${list
      .map((m) => {
        const it = m.item;
        return `<tr class="st-${m.status}" data-item="${esc(it.id)}" tabindex="0">
        <td><div class="t-name">${esc(it.name)}</div><div class="t-sub">${esc(it.category || 'Other')}${it.location ? ' · ' + esc(it.location) : ''}</div></td>
        <td>${pill(m.status)}</td>
        <td class="num"><span class="t-qty">${m.stock === null ? '–' : n1(m.stock)}</span> <span class="t-unit">${unitOf(it)}</span></td>
        <td>${m.stock === null ? '<span class="muted">Not checked yet</span>' : m.weeks === null ? '<span class="muted">' + (m.perWeek === 0 ? 'Not used lately' : 'Needs 2 checks') + '</span>' : esc(runsOut(m.weeks))}${m.perWeek ? `<div class="t-sub">uses ${n1(m.perWeek)} / week</div>` : ''}</td>
        <td class="num">${m.toBuy ? `<span class="t-buy ${m.status}">${m.toBuy} ${unitOf(it)}</span>` : '<span class="muted">–</span>'}</td>
        <td class="num">${m.cost ? rp(m.cost) : '<span class="muted">–</span>'}</td>
      </tr>`;
      })
      .join('')}</tbody></table></div>`;
}

/* Phone: compact rows grouped by what needs doing */
function stockGroups(list) {
  const groups = [
    ['buy', 'Buy now'],
    ['low', 'Running low'],
    ['unknown', 'Not checked yet'],
    ['ok', 'In stock'],
  ];
  return `<div class="mob-only">${groups
    .map(([st, title]) => {
      const rows = list.filter((m) => m.status === st);
      if (!rows.length) return '';
      const collapsed = st === 'ok' && !showOk && !query;
      return `<section class="group g-${st}" id="g-${st}">
        <button class="group-head" ${st === 'ok' ? 'data-act="toggleOk"' : 'tabindex="-1"'}><span class="dot ${st}"></span>${title}<b>${rows.length}</b>${st === 'ok' ? `<span class="chev">${collapsed ? 'Show' : 'Hide'}</span>` : ''}</button>
        ${collapsed ? '' : `<div class="rows">${rows.map(row).join('')}</div>`}
      </section>`;
    })
    .join('') || '<div class="empty">No matching items.</div>'}</div>`;
}

function row(m) {
  const it = m.item;
  let meta;
  if (m.stock === null) meta = 'Not checked yet';
  else if (m.weeks !== null) meta = runsOut(m.weeks);
  else if (m.perWeek === 0) meta = 'Not used since last check';
  else meta = 'Use rate after 2 checks';
  const action = m.toBuy
    ? `<span class="act ${m.status}"><small>Buy</small>${m.toBuy}</span>`
    : m.status === 'unknown'
    ? `<span class="act unknown"><small>Check</small>?</span>`
    : `<span class="act ok">${icon('tick')}</span>`;
  return `<button class="srow st-${m.status}" data-item="${esc(it.id)}">
    <span class="bar"></span>
    <span class="s-main"><span class="s-name">${esc(it.name)}</span><span class="s-meta">${esc(meta)}</span></span>
    <span class="s-stock"><b>${m.stock === null ? '–' : n1(m.stock)}</b><small>${unitOf(it)}</small></span>
    ${action}
  </button>`;
}

function shopPanel(all) {
  const need = all.filter((m) => m.toBuy > 0);
  const total = need.reduce((s, m) => s + m.cost, 0);
  return `<section class="panel shop-panel desk-only">
    <div class="panel-head"><h2>Shopping list</h2><span class="muted">${need.length} item${need.length === 1 ? '' : 's'}</span></div>
    ${need.length
      ? `<ul class="mini-list">${need
          .slice(0, 10)
          .map((m) => `<li data-item="${esc(m.item.id)}"><span class="dot ${m.status}"></span><span class="ml-name">${esc(m.item.name)}</span><b>${m.toBuy}</b><small>${unitOf(m.item)}</small></li>`)
          .join('')}${need.length > 10 ? `<li class="muted more">+${need.length - 10} more</li>` : ''}</ul>
        <div class="panel-total"><span>Est. total</span><b>${rp(total)}</b></div>
        <button class="btn primary block" data-act="startShop">${icon('cart')}${S.shop ? 'Resume shopping' : 'Start shopping mode'}</button>`
      : '<p class="muted pad">Nothing to buy right now.</p>'}
  </section>`;
}

function activityPanel() {
  const ev = OD().checks
    .map((c) => ({ t: c.date, k: c.recordedAt, txt: `<b>${esc(c.itemName)}</b> checked — ${n1(c.qty)} left`, by: c.by, type: 'check' }))
    .concat(OD().purchases.map((p) => ({ t: p.date, k: p.recordedAt, txt: `<b>${esc(p.itemName)}</b> bought — +${n1(p.qty)}`, by: p.by, type: 'buy' })))
    .sort((a, b) => (b.t + (b.k || '')).localeCompare(a.t + (a.k || '')))
    .slice(0, 8);
  return `<section class="panel desk-only">
    <div class="panel-head"><h2>Recent activity</h2></div>
    <ul class="activity">${ev.map((e) => `<li class="${e.type}"><span>${e.txt}</span><small>${fdate(e.t)} · ${esc(e.by || '')}</small></li>`).join('') || '<li class="muted">No activity yet.</li>'}</ul>
  </section>`;
}

/* ---------- Check stock ---------- */

function pageCheck() {
  if (!S.draft) S.draft = { date: today(), values: {} };
  const vals = S.draft.values;
  const items = activeItems();
  const filled = Object.keys(vals).filter((k) => vals[k] !== '' && itemById(k)).length;
  const q = checkQuery.trim().toLowerCase();
  const shown = items.filter((i) => !q || i.name.toLowerCase().includes(q));
  const groups = {};
  shown.forEach((i) => (groups[i.category || 'Other'] = groups[i.category || 'Other'] || []).push(i));
  const order = Object.keys(groups).sort((a, b) => (CATEGORIES.indexOf(a) + 1 || 99) - (CATEGORIES.indexOf(b) + 1 || 99));
  const pct = items.length ? Math.round((filled / items.length) * 100) : 0;
  return `<div class="check-page">
    <div class="check-main">
      <p class="lead">Count what's left of each item and enter the number. Empty items are skipped. <span class="muted">Tip: the first tap on − or + starts from the last count.</span></p>
      <div class="check-tools">
        <label class="field inline"><span>Date</span><input type="date" value="${esc(S.draft.date)}" max="${today()}" data-input="checkDate"></label>
        <label class="search">${icon('search')}<input type="search" placeholder="Find item" value="${esc(checkQuery)}" data-input="checkQuery"></label>
      </div>
      ${order
        .map(
          (g) => `<section class="check-group"><h3>${esc(g)} <span>${groups[g].length}</span></h3><div class="check-rows">${groups[g]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((i) => {
              const m = calc(i);
              const v = vals[i.id] ?? '';
              return `<div class="crow ${v !== '' ? 'filled' : ''}" data-row="${esc(i.id)}">
                <div class="c-main"><div class="c-name">${esc(i.name)}</div>
                <div class="c-meta">${m.last ? `Last: <b>${n1(m.last.qty)}</b> ${unitOf(i)} · ${fdate(m.last.date)}` : 'Never checked'}${i.location ? ' · ' + esc(i.location) : ''}</div></div>
                <div class="stepper">
                  <button data-step="-1" data-id="${esc(i.id)}" aria-label="Less">−</button>
                  <input class="qty-input" type="number" inputmode="decimal" min="0" step="any" placeholder="${esc(i.unit || 'qty')}" value="${esc(v)}" data-qty="${esc(i.id)}">
                  <button data-step="1" data-id="${esc(i.id)}" aria-label="More">+</button>
                </div>
              </div>`;
            })
            .join('')}</div></section>`
        )
        .join('') || '<div class="empty">No items to check yet. Add items first.</div>'}
    </div>
    <aside class="check-side desk-only">
      <div class="panel sticky">
        <div class="panel-head"><h2>Progress</h2></div>
        <div class="progress"><div style="width:${pct}%"></div></div>
        <p class="prog-txt"><b data-filled>${filled}</b> of ${items.length} items entered</p>
        <button class="btn primary block big" data-act="saveCheck" ${filled ? '' : 'disabled'}>Save check</button>
        <button class="btn ghost block" data-act="clearCheck">Clear entries</button>
      </div>
    </aside>
    <div class="savebar mob-only">
      <span><b data-filled>${filled}</b> / ${items.length} entered</span>
      <button class="btn primary" data-act="saveCheck" ${filled ? '' : 'disabled'}>Save check</button>
    </div>
  </div>`;
}

function setDraft(id, v) {
  S.draft = S.draft || { date: today(), values: {} };
  if (v === '' || v === null) delete S.draft.values[id];
  else S.draft.values[id] = v;
  save();
  const r = $(`[data-row="${CSS.escape(id)}"]`);
  if (r) r.classList.toggle('filled', v !== '' && v !== null);
  const n = Object.keys(S.draft.values).filter((k) => itemById(k)).length;
  $$('[data-filled]').forEach((e) => (e.textContent = n));
  $$('[data-act="saveCheck"]').forEach((b) => (b.disabled = !n));
  const total = activeItems().length;
  const bar = $('.progress div');
  if (bar) bar.style.width = (total ? Math.round((n / total) * 100) : 0) + '%';
}

function saveCheck() {
  const vals = S.draft.values;
  const date = S.draft.date || today();
  const now = new Date().toISOString();
  const checks = Object.keys(vals)
    .filter((k) => vals[k] !== '' && !isNaN(Number(vals[k])) && itemById(k))
    .map((itemId) => ({ id: uid(), date, itemId, itemName: itemById(itemId).name, qty: Number(vals[itemId]), by: S.session.name, recordedAt: now, office: offOf(itemById(itemId)) }));
  if (!checks.length) return;
  S.draft = null;
  view = 'home';
  if (document.activeElement) document.activeElement.blur();
  send('addChecks', { checks }, (d) => d.checks.push(...checks));
  const all = allCalc();
  const buy = all.filter((m) => m.status === 'buy').length;
  const low = all.filter((m) => m.status === 'low').length;
  modal(
    'Stock check saved',
    `<div class="result">
      <div class="result-icon">${icon('tick')}</div>
      <p><b>${checks.length}</b> item${checks.length > 1 ? 's' : ''} recorded.</p>
      <div class="result-kpis"><div class="kpi buy"><span class="kpi-n">${buy}</span><span class="kpi-l">Buy now</span></div><div class="kpi low"><span class="kpi-n">${low}</span><span class="kpi-l">Running low</span></div></div>
      ${buy + low ? `<button class="btn primary block big" data-act="startShop">${icon('cart')}Switch to shopping mode</button>` : '<p class="muted">Everything is stocked. Nothing to buy.</p>'}
      <button class="btn ghost block" data-act="close">Later</button>
    </div>`
  );
}

/* ---------- Shopping (planning page) ---------- */

function pageShop() {
  const all = allCalc();
  const need = all.filter((m) => m.toBuy > 0);
  const total = need.reduce((s, m) => s + m.cost, 0);
  const recent = OD().purchases.slice().sort((a, b) => (b.date + (b.recordedAt || '')).localeCompare(a.date + (a.recordedAt || ''))).slice(0, 20);
  return `<div class="two-col">
    <section class="panel">
      <div class="panel-head"><h2>Shopping list</h2><span class="muted">${need.length} item${need.length === 1 ? '' : 's'}</span></div>
      ${need.length
        ? `<div class="rows">${need.map(row).join('')}</div>
          <div class="panel-total"><span>Est. total</span><b>${rp(total)}</b></div>
          <div class="row-gap"><button class="btn primary big grow" data-act="startShop">${icon('cart')}${S.shop ? 'Resume shopping' : 'Start shopping mode'}</button><button class="btn big" data-act="copyList">Share list</button></div>`
        : `<div class="empty">Nothing needs buying right now.</div><button class="btn block" data-act="startShop">${icon('cart')}Start an empty shopping list</button>`}
    </section>
    <div class="stack">
    ${receiptsPanel()}
    <section class="panel">
      <div class="panel-head"><h2>Recent purchases</h2><button class="btn small" data-act="newPurchase">${icon('plus')}Record</button></div>
      <div class="log-list">${recent
        .map(
          (p) => `<div class="log"><div class="l-body"><div class="l-name">${esc(p.itemName)} <b class="plus">+${n1(p.qty)}</b></div><div class="l-meta">${fdate(p.date, true)} · ${esc(p.by || '')}${p.total ? ' · ' + rp(p.total) : ''}${p.store ? ' · ' + esc(p.store) : ''}</div></div>
          <button class="icon-btn danger" data-delpurchase="${esc(p.id)}" title="Delete">${icon('trash')}</button></div>`
        )
        .join('') || '<div class="empty">No purchases recorded yet.</div>'}</div>
    </section>
    </div>
  </div>`;
}

function listText() {
  const need = allCalc().filter((m) => m.toBuy > 0);
  const lines = (st) => need.filter((m) => m.status === st).map((m) => `- ${m.item.name}: ${m.toBuy} ${m.item.unit || ''}`.trim()).join('\n');
  let t = `*Office shopping list*\n${fdate(today(), true)}\n`;
  if (need.some((m) => m.status === 'buy')) t += `\nBuy now:\n${lines('buy')}\n`;
  if (need.some((m) => m.status === 'low')) t += `\nRunning low:\n${lines('low')}\n`;
  return t + `\nEst. total: ${rp(need.reduce((s, m) => s + m.cost, 0))}`;
}
async function copyList() {
  const t = listText();
  if (navigator.share) {
    try {
      return await navigator.share({ text: t });
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(t);
    toast('Shopping list copied');
  } catch (e) {
    modal('Shopping list', `<textarea class="copybox" readonly>${esc(t)}</textarea>`);
  }
}


/* ---------- Receipts ---------- */

const TPL_DEFAULT = {
  title: 'SHOPPING RECEIPT',
  orgName: '',
  orgTagline: 'Office logistics',
  orgAddress: '',
  orgContact: '',
  forLabel: 'PURCHASED FOR',
  forText: 'Office supplies & household needs',
  note: 'Please keep the store receipts together with this summary.',
  signerName: '',
  signerRole: 'Logistics',
  showBank: false,
  bankLabel: 'REIMBURSE TO',
  bankName: '',
  accountName: '',
  accountNo: '',
};
const tplKey = () => 'receipt:' + curOffice().id;
function getTpl() {
  let saved = {};
  const st = S.data.settings || {};
  try {
    saved = JSON.parse(st[tplKey()] || (curOffice().id === offices()[0].id ? st.receipt : '') || '{}');
  } catch (e) {}
  return Object.assign({}, TPL_DEFAULT, { orgName: curOffice().name }, saved);
}

/** Purchases grouped into shopping trips (one receipt each). */
function tripGroups() {
  const g = {};
  OD().purchases.forEach((p) => {
    const k = p.trip || 'd' + p.date + (p.by || '');
    (g[k] = g[k] || { key: k, date: p.date, list: [] }).list.push(p);
  });
  return Object.values(g)
    .map((t) => {
      t.list.sort((a, b) => a.itemName.localeCompare(b.itemName));
      t.total = t.list.reduce((s, p) => s + (Number(p.total) || 0), 0);
      t.missing = t.list.filter((p) => !has(p.total)).length;
      t.by = [...new Set(t.list.map((p) => p.by).filter(Boolean))].join(', ');
      t.store = [...new Set(t.list.map((p) => p.store).filter(Boolean))].join(', ');
      t.at = t.list.reduce((m, p) => ((p.recordedAt || '') > m ? p.recordedAt : m), '');
      return t;
    })
    .sort((a, b) => (b.date + b.at).localeCompare(a.date + a.at));
}
function receiptNo(t) {
  const sameDay = tripGroups().filter((x) => x.date === t.date).reverse();
  const n = sameDay.findIndex((x) => x.key === t.key) + 1;
  return `LOG-${t.date.replace(/-/g, '')}-${String(n || 1).padStart(2, '0')}`;
}

function receiptsPanel() {
  const trips = tripGroups().slice(0, 12);
  return `<section class="panel">
    <div class="panel-head"><h2>Receipts</h2>${adm(`<button class="btn small" data-act="editTpl">${icon('edit')}Edit template</button>`)}</div>
    <div class="log-list">${trips
      .map(
        (t) => `<button class="log rc-row" data-receipt="${esc(t.key)}"><span class="rc-ic">${icon('receipt')}</span><div class="l-body"><div class="l-name">${fdate(t.date, true)} · ${t.list.length} item${t.list.length > 1 ? 's' : ''}</div><div class="l-meta">${esc(t.by)}${t.store ? ' · ' + esc(t.store) : ''}</div></div><b class="rc-total">${rp(t.total)}</b></button>`
      )
      .join('') || '<div class="empty">Receipts appear here after you record purchases.</div>'}</div>
  </section>`;
}

let receiptKey = null;
function openReceipt(key) {
  const t = tripGroups().find((x) => x.key === key);
  if (!t) return;
  receiptKey = key;
  const T = getTpl();
  const no = receiptNo(t);
  const signer = T.signerName || t.by || S.session.name;
  const bank = T.showBank && (T.bankName || T.accountNo);
  $('#modal-root').innerHTML = `<div class="rc-overlay">
    <div class="rc-bar">
      <button class="icon-btn" data-act="close" title="Close">${icon('close')}</button>
      <b>Receipt ${esc(no)}</b>
      <span class="rc-tools">
        ${adm(`<button class="btn small" data-act="editTpl">${icon('edit')}<span>Edit</span></button>`)}
        <button class="btn small" data-act="copyReceipt">${icon('list')}<span>Copy text</span></button>
        <button class="btn small primary" data-act="printReceipt">${icon('print')}<span>Print / PDF</span></button>
      </span>
    </div>
    <div class="rc-scroll">
    <article class="paper">
      <section class="pp-left">
        <div class="pp-brand"><img src="./icons/icon-192.png" alt=""><div><b>${esc(T.orgName)}</b><small>${esc(T.orgTagline)}</small></div></div>
        ${T.orgAddress || T.orgContact ? `<div class="pp-org">${T.orgAddress ? `<p>${esc(T.orgAddress).replace(/\n/g, '<br>')}</p>` : ''}${T.orgContact ? `<p class="strong">${esc(T.orgContact).replace(/\n/g, '<br>')}</p>` : ''}</div>` : ''}
        <table class="pp-table">
          <thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Price</th></tr></thead>
          <tbody>${t.list
            .map((p) => {
              const it = itemById(p.itemId);
              return `<tr><td><b>${esc(p.itemName)}</b><small>${it && it.unit ? esc(it.unit) : ''}${p.store ? (it && it.unit ? ' · ' : '') + esc(p.store) : ''}</small></td><td class="num">${n1(p.qty)}</td><td class="num">${has(p.total) ? rp(p.total) : '–'}</td></tr>`;
            })
            .join('')}</tbody>
        </table>
        <div class="pp-totals">
          <div><span>Items</span><b>${t.list.length}</b></div>
          <div><span>Subtotal</span><b>${rp(t.total)}</b></div>
          <div class="grand"><span>TOTAL SPENT</span><b>${rp(t.total)}</b></div>
          ${t.missing ? `<p class="pp-warn">${t.missing} item${t.missing > 1 ? 's have' : ' has'} no price recorded.</p>` : ''}
        </div>
        ${T.note ? `<p class="pp-note">${esc(T.note)}</p>` : ''}
      </section>
      <section class="pp-right">
        <span class="pp-ring"></span>
        <h1>${esc(T.title)}</h1>
        <dl class="pp-meta">
          <dt>Receipt no</dt><dd>${esc(no)}</dd>
          <dt>Date</dt><dd>${fdate(t.date, true)}</dd>
          ${t.store ? `<dt>Store</dt><dd>${esc(t.store)}</dd>` : ''}
        </dl>
        <h3>BOUGHT BY</h3>
        <p>${esc(t.by || S.session.name)}</p>
        ${T.forLabel || T.forText ? `<h3>${esc(T.forLabel)}</h3><p>${esc(T.forText).replace(/\n/g, '<br>')}</p>` : ''}
        ${bank ? `<h3>${esc(T.bankLabel)}</h3><dl class="pp-meta"><dt>Bank</dt><dd>${esc(T.bankName)}</dd>${T.accountName ? `<dt>Name</dt><dd>${esc(T.accountName)}</dd>` : ''}<dt>Account</dt><dd>${esc(T.accountNo)}</dd></dl>` : ''}
        <span class="pp-plus"><i></i><i></i></span>
        <div class="pp-sign"><b>${esc(signer)}</b><small>${esc(T.signerRole)}</small></div>
      </section>
    </article>
    </div>
  </div>`;
  document.body.classList.add('modal-open');
}

function receiptText(key) {
  const t = tripGroups().find((x) => x.key === key);
  const T = getTpl();
  let s = `*${T.title}* — ${receiptNo(t)}\n${T.orgName}\n${fdate(t.date, true)}${t.store ? ' · ' + t.store : ''}\nBought by: ${t.by}\n\n`;
  s += t.list.map((p) => `- ${p.itemName} × ${n1(p.qty)}: ${has(p.total) ? rp(p.total) : '–'}`).join('\n');
  s += `\n\n*Total spent: ${rp(t.total)}*`;
  if (T.showBank && T.accountNo) s += `\n\n${T.bankLabel}: ${T.bankName} ${T.accountNo}${T.accountName ? ' a.n. ' + T.accountName : ''}`;
  return s;
}

function editTemplate() {
  const T = getTpl();
  const back = receiptKey;
  const f = (name, label, ph, area) =>
    `<label class="field"><span>${label}</span>${area ? `<textarea name="${name}" rows="2" placeholder="${esc(ph || '')}">${esc(T[name])}</textarea>` : `<input name="${name}" value="${esc(T[name])}" placeholder="${esc(ph || '')}">`}</label>`;
  modal(
    'Receipt template',
    `<form id="f-tpl" class="form">
      <p class="hint">Template for <b>${esc(curOffice().name)}</b>. These words appear on every receipt of this office and are saved to the spreadsheet.</p>
      ${f('title', 'Title')}
      <div class="two">${f('orgName', 'Organisation name')}${f('orgTagline', 'Tagline')}</div>
      ${f('orgAddress', 'Address', 'Optional', true)}
      ${f('orgContact', 'Contact (email, phone, website)', 'Optional', true)}
      <div class="two">${f('forLabel', 'Section label')}${f('forText', 'Section text')}</div>
      ${f('note', 'Footer note', 'Optional', true)}
      <div class="two">${f('signerName', 'Signed by', 'Empty = the buyer')}${f('signerRole', 'Role')}</div>
      <label class="check"><input type="checkbox" name="showBank" ${T.showBank ? 'checked' : ''}> Show a bank account on the receipt</label>
      <div class="bank-fields" ${T.showBank ? '' : 'hidden'}>
        ${f('bankLabel', 'Label')}
        <div class="two">${f('bankName', 'Bank', 'e.g. BCA')}${f('accountNo', 'Account number')}</div>
        ${f('accountName', 'Account holder name')}
      </div>
      <button class="btn primary block big" type="submit">Save template</button>
      <button class="btn ghost block" type="button" data-act="resetTpl">Restore default words</button>
    </form>`
  );
  const form = $('#f-tpl');
  form.showBank.addEventListener('change', () => ($('.bank-fields').hidden = !form.showBank.checked));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const tpl = {};
    Object.keys(TPL_DEFAULT).forEach((k) => (tpl[k] = k === 'showBank' ? form.showBank.checked : (form[k].value || '').trim()));
    const value = JSON.stringify(tpl);
    closeModal();
    const key = tplKey();
    send('saveSetting', { key, value }, (d) => (d.settings = Object.assign({}, d.settings, { [key]: value })));
    toast('Template saved for ' + curOffice().name);
    if (back) openReceipt(back);
  });
}

/* ---------- Shopping mode ---------- */

function startShop() {
  closeModal();
  fabOpen = false;
  if (S.shop && S.shop.office) S.office = S.shop.office;
  if (!S.shop) {
    const need = allCalc().filter((m) => m.toBuy > 0);
    S.shop = { startedAt: new Date().toISOString(), office: curOffice().id, list: need.map((m) => ({ itemId: m.item.id, qty: m.toBuy, done: false })) };
    save();
  }
  shopOpen = true;
  render();
  window.scrollTo(0, 0);
}

function renderShopping(app) {
  const list = S.shop.list.filter((x) => itemById(x.itemId));
  const todo = list.filter((x) => !x.done);
  const done = list.filter((x) => x.done);
  const pct = list.length ? Math.round((done.length / list.length) * 100) : 0;
  const card = (x) => {
    const it = itemById(x.itemId);
    const m = calc(it);
    return `<div class="shop-row ${x.done ? 'done' : ''}">
      <button class="tick" data-toggle="${esc(x.itemId)}" aria-label="${x.done ? 'Mark as not bought' : 'Mark as bought'}">${icon('tick')}</button>
      <div class="sh-main" data-toggle="${esc(x.itemId)}">
        <div class="sh-name">${esc(it.name)}</div>
        <div class="sh-meta">${m.stock === null ? 'not checked' : `${n1(m.stock)} ${unitOf(it)} left`}${it.store ? ' · ' + esc(it.store) : ''}</div>
      </div>
      <div class="sh-qty">
        <button data-shopstep="-1" data-id="${esc(x.itemId)}" aria-label="Less">−</button>
        <span><b>${n1(x.qty)}</b><small>${unitOf(it)}</small></span>
        <button data-shopstep="1" data-id="${esc(x.itemId)}" aria-label="More">+</button>
      </div>
    </div>`;
  };
  app.innerHTML = `<div class="shopping">
    <header class="shop-top">
      <button class="icon-btn" data-act="exitShop" title="Back to app">${icon('close')}</button>
      <div class="shop-title"><h1>Shopping</h1><small><b>${done.length}</b> of ${list.length} in cart</small></div>
      <button class="btn small ghost" data-act="peekStock">${icon('chart')}Stock</button>
    </header>
    <div class="progress thick"><div style="width:${pct}%"></div></div>
    <main class="shop-body">
      ${todo.length ? `<h3 class="shop-sec">To buy · ${todo.length}</h3>${todo.map(card).join('')}` : list.length ? '<div class="all-done">Everything is in the cart</div>' : '<div class="empty">The list is empty. Add items below.</div>'}
      <button class="add-line" data-act="shopAdd">${icon('plus')}Add an item to this list</button>
      ${done.length ? `<h3 class="shop-sec">In cart · ${done.length}</h3>${done.map(card).join('')}` : ''}
      <button class="link-btn" data-act="cancelShop">Cancel this shopping trip</button>
    </main>
    <footer class="shop-foot">
      <button class="btn primary big block" data-act="finishShop" ${done.length ? '' : 'disabled'}>${done.length ? `Finish & record ${done.length} purchase${done.length > 1 ? 's' : ''}` : 'Tick items as you buy them'}</button>
    </footer>
  </div>`;
}

function shopToggle(id) {
  const x = S.shop.list.find((l) => l.itemId === id);
  if (!x) return;
  x.done = !x.done;
  save();
  render();
}
function shopStep(id, d) {
  const x = S.shop.list.find((l) => l.itemId === id);
  if (!x) return;
  x.qty = Math.max(0, (Number(x.qty) || 0) + d);
  if (x.qty === 0) {
    if (confirm('Remove this item from the list?')) S.shop.list = S.shop.list.filter((l) => l !== x);
    else x.qty = 1;
  }
  save();
  render();
}

function shopAdd() {
  const inList = new Set(S.shop.list.map((x) => x.itemId));
  const opts = allCalc().filter((m) => !inList.has(m.item.id));
  modal(
    'Add to shopping list',
    `<label class="search">${icon('search')}<input type="search" placeholder="Find item" data-input="pick"></label>
    <div class="pick-list">${opts
      .map((m) => `<button class="pick" data-pick="${esc(m.item.id)}" data-name="${esc(m.item.name.toLowerCase())}"><span class="dot ${m.status}"></span><span class="pk-name">${esc(m.item.name)}</span><small>${m.stock === null ? '' : n1(m.stock) + ' ' + unitOf(m.item) + ' left'}</small></button>`)
      .join('') || '<p class="muted">Every item is already on the list.</p>'}</div>
    <button class="btn ghost block" data-act="newItem">${icon('plus')}New item not in the list</button>`
  );
}

function peekStock() {
  const all = allCalc();
  const sec = (st, title) => {
    const r = all.filter((m) => m.status === st);
    return r.length
      ? `<h3 class="peek-h"><span class="dot ${st}"></span>${title} <span class="muted">${r.length}</span></h3><ul class="peek">${r
          .map((m) => `<li><span>${esc(m.item.name)}</span><b>${m.stock === null ? '–' : n1(m.stock)}</b><small>${unitOf(m.item)}</small></li>`)
          .join('')}</ul>`
      : '';
  };
  modal('Stock right now', `${sec('buy', 'Buy now')}${sec('low', 'Running low')}${sec('unknown', 'Not checked')}${sec('ok', 'In stock')}`);
}

function finishShop() {
  const done = S.shop.list.filter((x) => x.done && itemById(x.itemId));
  const left = S.shop.list.filter((x) => !x.done).length;
  modal(
    'Record purchases',
    `<form id="f-finish" class="form">
      <div class="two"><label class="field"><span>Date</span><input type="date" name="date" value="${today()}" max="${today()}"></label>
      <label class="field"><span>Store</span><input name="store" placeholder="e.g. Minimarket"></label></div>
      <div class="finish-list">${done
        .map((x) => {
          const it = itemById(x.itemId);
          return `<div class="fin-row"><div class="fin-name">${esc(it.name)}<small>${n1(x.qty)} ${unitOf(it)}</small></div>
          <label class="field"><span>Total price (Rp)</span><input type="number" inputmode="numeric" min="0" name="p_${esc(x.itemId)}" value="${it.price ? it.price * x.qty : ''}"></label></div>`;
        })
        .join('')}</div>
      ${left ? `<p class="hint">${left} unticked item${left > 1 ? 's' : ''} will be dropped from this trip. They stay on the shopping list if still needed.</p>` : ''}
      <button class="btn primary block big" type="submit">Save ${done.length} purchase${done.length > 1 ? 's' : ''}</button>
      <button class="btn ghost block" type="button" data-act="close">Back to shopping</button>
    </form>`
  );
  $('#f-finish').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    const now = new Date().toISOString();
    const trip = uid();
    const purchases = done.map((x) => {
      const it = itemById(x.itemId);
      const v = f['p_' + x.itemId].value;
      return { id: uid(), date: f.date.value || today(), itemId: it.id, itemName: it.name, qty: Number(x.qty), total: v === '' ? null : Number(v), by: S.session.name, store: f.store.value.trim() || it.store || '', note: '', recordedAt: now, trip, office: offOf(it) };
    });
    S.shop = null;
    shopOpen = false;
    view = 'home';
    closeModal();
    send('addPurchases', { purchases }, (d) => d.purchases.push(...purchases));
    toast(`${purchases.length} purchase${purchases.length > 1 ? 's' : ''} recorded`);
    openReceipt(trip);
  });
}

/* ---------- Items ---------- */

function pageItems() {
  const items = OD().items.slice().sort((a, b) => (a.active === 'NO') - (b.active === 'NO') || (CATEGORIES.indexOf(a.category) + 1 || 99) - (CATEGORIES.indexOf(b.category) + 1 || 99) || a.name.localeCompare(b.name));
  if (!items.length) return emptyStart();
  const q = query.trim().toLowerCase();
  const list = items.filter((i) => (catFilter === 'All' || (i.category || 'Other') === catFilter) && (!q || i.name.toLowerCase().includes(q)));
  const cats = ['All'].concat(CATEGORIES.filter((c) => items.some((i) => (i.category || 'Other') === c)));
  return `
    <div class="items-head">
      <label class="search">${icon('search')}<input type="search" placeholder="Search items" value="${esc(query)}" data-input="query"></label>
      <div class="row-gap"><button class="btn" data-act="openRef">${icon('list')}Reference list</button><button class="btn primary" data-act="newItem">${icon('plus')}Add item</button></div>
    </div>
    <div class="chips">${cats.map((c) => `<button class="chip ${catFilter === c ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <div class="item-grid">${list
      .map((i) => {
        const m = calc(i);
        return `<button class="icard ${i.active === 'NO' ? 'off' : ''}" data-edit="${esc(i.id)}">
          <div class="ic-top"><span class="ic-name">${esc(i.name)}</span>${i.active === 'NO' ? '<span class="pill unknown">Hidden</span>' : pill(m.status)}</div>
          <div class="ic-facts">
            <span><small>Min</small>${n1(i.minStock)}</span><span><small>Ideal</small>${n1(i.idealStock)}</span><span><small>Unit</small>${esc(i.unit || '–')}</span><span><small>Price</small>${i.price ? rp(i.price) : '–'}</span>
          </div>
          <div class="ic-sub">${esc(i.category || 'Other')}${i.location ? ' · ' + esc(i.location) : ''}${i.store ? ' · ' + esc(i.store) : ''}</div>
        </button>`;
      })
      .join('') || '<div class="empty">No matching items.</div>'}</div>`;
}

function itemForm(id) {
  const it = itemById(id) || { active: 'YES' };
  const isNew = !it.id;
  const cats = CATEGORIES.includes(it.category) || !it.category ? CATEGORIES : CATEGORIES.concat(it.category);
  modal(
    isNew ? 'Add item' : 'Edit item',
    `<form id="f-item" class="form">
      <label class="field"><span>Item name</span><input name="name" list="ref-names" value="${esc(it.name || '')}" required maxlength="80" autocomplete="off" placeholder="Type, or pick a suggestion"></label>
      <datalist id="ref-names">${REF.map((r) => `<option value="${esc(r.name)}">`).join('')}</datalist>
      <div class="two">
        <label class="field"><span>Category</span><select name="category">${cats.map((c) => `<option ${c === (it.category || 'Other') ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        <label class="field"><span>Unit</span><input name="unit" value="${esc(it.unit || '')}" placeholder="bottle, pack, can" required></label>
      </div>
      <div class="two">
        <label class="field"><span>Min stock</span><input type="number" name="minStock" min="0" step="any" inputmode="decimal" value="${it.minStock ?? ''}" required></label>
        <label class="field"><span>Ideal stock</span><input type="number" name="idealStock" min="0" step="any" inputmode="decimal" value="${it.idealStock ?? ''}" required></label>
      </div>
      <p class="hint"><b>Min</b> = when it counts as running low. <b>Ideal</b> = how many you want after shopping.</p>
      <label class="field"><span>Unit price (Rp)</span><input type="number" name="price" min="0" step="any" inputmode="numeric" value="${it.price ?? ''}"></label>
      <div class="two">
        <label class="field"><span>Stored at</span><input name="location" value="${esc(it.location || '')}" placeholder="e.g. Pantry"></label>
        <label class="field"><span>Usually bought at</span><input name="store" value="${esc(it.store || '')}" placeholder="e.g. Minimarket"></label>
      </div>
      ${isNew ? '' : `<label class="check"><input type="checkbox" name="active" ${it.active !== 'NO' ? 'checked' : ''}> Still in use (untick to hide this item)</label>`}
      <button class="btn primary block big" type="submit">Save item</button>
      ${isNew ? '' : `<button class="btn ghost block" type="button" data-act="detail" data-id="${esc(it.id)}">View stock history</button>`}
    </form>`
  );
  const f = $('#f-item');
  f.name.addEventListener('change', () => {
    const r = REF.find((x) => x.name.toLowerCase() === f.name.value.trim().toLowerCase());
    if (!r) return;
    f.category.value = r.category;
    if (!f.unit.value) f.unit.value = r.unit;
    if (!f.minStock.value) f.minStock.value = 1;
    if (!f.idealStock.value) f.idealStock.value = Math.max(2, r.monthly || 0);
  });
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = f.name.value.trim();
    if (OD().items.some((x) => x.id !== it.id && x.name.toLowerCase() === name.toLowerCase())) return toast('An item with this name already exists');
    const n = (v) => (v === '' ? null : Number(v));
    const item = {
      office: it.office || curOffice().id,
      id: it.id || uid(),
      name,
      category: f.category.value,
      unit: f.unit.value.trim(),
      minStock: n(f.minStock.value),
      idealStock: n(f.idealStock.value),
      price: n(f.price.value),
      location: f.location.value.trim(),
      store: f.store.value.trim(),
      active: isNew || f.active.checked ? 'YES' : 'NO',
      updatedBy: S.session.name,
      updatedAt: new Date().toISOString(),
    };
    closeModal();
    if (isNew && S.shop && shopOpen) S.shop.list.push({ itemId: item.id, qty: 1, done: false });
    send('saveItem', { item }, (d) => {
      const i = d.items.findIndex((x) => x.id === item.id);
      if (i >= 0) d.items[i] = item;
      else d.items.push(item);
    });
    toast(isNew ? 'Item added' : 'Item saved');
  });
}

function openRef() {
  const have = new Set(OD().items.map((i) => i.name.toLowerCase()));
  const groups = {};
  REF.forEach((r) => (groups[r.category] = groups[r.category] || []).push(r));
  modal(
    'Reference list',
    `<p class="hint">Tick the items you want to track. They start with min 1 — you can edit everything afterwards, and add items that are not on this list.</p>
    <form id="f-ref" class="form">
      ${Object.keys(groups)
        .map(
          (g) => `<h3 class="ref-h">${esc(g)}</h3><div class="ref-list">${groups[g]
            .map((r) => {
              const added = have.has(r.name.toLowerCase());
              return `<label class="ref ${added ? 'added' : ''}"><input type="checkbox" name="r" value="${esc(r.name)}" ${added ? 'disabled checked' : ''}><span>${esc(r.name)}</span><small>${added ? 'added' : esc(r.unit)}</small></label>`;
            })
            .join('')}</div>`
        )
        .join('')}
      <div class="sticky-foot"><button class="btn primary block big" type="submit">Add selected items</button></div>
    </form>`
  );
  $('#f-ref').addEventListener('submit', (e) => {
    e.preventDefault();
    const picked = $$('#f-ref input[name=r]:checked:not(:disabled)').map((x) => REF.find((r) => r.name === x.value));
    if (!picked.length) return toast('Nothing selected');
    closeModal();
    const now = new Date().toISOString();
    const items = picked.map((r) => ({ office: curOffice().id, id: uid(), name: r.name, category: r.category, unit: r.unit, minStock: 1, idealStock: Math.max(2, r.monthly || 0), price: null, location: '', store: '', active: 'YES', updatedBy: S.session.name, updatedAt: now }));
    items.forEach((item) => S.outbox.push({ action: 'saveItem', payload: { item }, id: uid() }));
    S.data.items.push(...items);
    save();
    render();
    flush();
    toast(`${items.length} item${items.length > 1 ? 's' : ''} added`);
  });
}

/* ---------- Item detail ---------- */

function detail(id) {
  const it = itemById(id);
  if (!it) return;
  const m = calc(it);
  const hist = m.checks
    .map((c) => ({ t: c.date, k: c.recordedAt, txt: `Checked — <b>${n1(c.qty)}</b> left`, by: c.by }))
    .concat(m.buys.map((p) => ({ t: p.date, k: p.recordedAt, txt: `Bought — <b>+${n1(p.qty)}</b>${p.total ? ' · ' + rp(p.total) : ''}`, by: p.by, buy: true })))
    .sort((a, b) => (b.t + (b.k || '')).localeCompare(a.t + (a.k || '')))
    .slice(0, 12);
  modal(
    it.name,
    `<div class="detail">
      <div class="d-head">${pill(m.status)}<span class="muted">${esc(it.category || 'Other')}${it.location ? ' · ' + esc(it.location) : ''}</span></div>
      <div class="d-stats">
        <div class="big-stat"><span>${m.stock === null ? '–' : n1(m.stock)}</span><small>${unitOf(it)} in stock</small></div>
        <div class="big-stat ${m.toBuy ? m.status : ''}"><span>${m.toBuy || '–'}</span><small>to buy${m.cost ? ' · ' + rp(m.cost) : ''}</small></div>
        <div><span>${m.perWeek === null ? '–' : n1(m.perWeek)}</span><small>used per week</small></div>
        <div><span>${m.weeks === null ? '–' : esc(runsOut(m.weeks).replace(' left', ''))}</span><small>until empty</small></div>
      </div>
      <p class="muted small">Min ${n1(it.minStock)} · ideal ${n1(it.idealStock)} · ${it.price ? rp(it.price) + ' per ' + esc(it.unit || 'unit') : 'no price set'}${it.store ? ' · ' + esc(it.store) : ''}</p>
      <h3>History</h3>
      <ul class="timeline">${hist.map((h) => `<li class="${h.buy ? 'in' : ''}"><span>${h.txt}</span><small>${fdate(h.t, true)} · ${esc(h.by || '')}</small></li>`).join('') || '<li class="muted">No history yet.</li>'}</ul>
      <div class="two">
        <button class="btn" data-edit="${esc(it.id)}">${icon('edit')}Edit</button>
        <button class="btn primary" data-buy="${esc(it.id)}" data-qty="${m.toBuy || ''}">${icon('cart')}Record purchase</button>
      </div>
    </div>`
  );
}

/* ---------- Record a single purchase ---------- */

function purchaseForm(itemId, qty) {
  const items = activeItems().sort((a, b) => a.name.localeCompare(b.name));
  const it0 = itemById(itemId);
  modal(
    'Record purchase',
    `<form id="f-buy" class="form">
      <label class="field"><span>Item</span><select name="itemId" required><option value="">Choose item</option>${items.map((i) => `<option value="${esc(i.id)}" ${i.id === itemId ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}</select></label>
      <div class="two">
        <label class="field"><span>Quantity <small id="buy-unit">${esc(it0 ? it0.unit : '')}</small></span><input type="number" name="qty" inputmode="decimal" min="0" step="any" value="${qty || ''}" required></label>
        <label class="field"><span>Total price (Rp)</span><input type="number" name="total" inputmode="numeric" min="0" value="${it0 && qty && it0.price ? it0.price * qty : ''}"></label>
      </div>
      <div class="two">
        <label class="field"><span>Date</span><input type="date" name="date" value="${today()}" max="${today()}"></label>
        <label class="field"><span>Store</span><input name="store" value="${esc(it0 ? it0.store : '')}"></label>
      </div>
      <label class="field"><span>Note</span><input name="note" placeholder="Optional"></label>
      <button class="btn primary block big" type="submit">Save purchase</button>
    </form>`
  );
  const f = $('#f-buy');
  const auto = () => {
    const i = itemById(f.itemId.value);
    $('#buy-unit').textContent = i ? i.unit || '' : '';
    if (i && i.price && f.qty.value) f.total.value = i.price * Number(f.qty.value);
    if (i && !f.store.value) f.store.value = i.store || '';
  };
  f.itemId.addEventListener('change', auto);
  f.qty.addEventListener('input', auto);
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const i = itemById(f.itemId.value);
    if (!i) return;
    const p = { id: uid(), date: f.date.value || today(), itemId: i.id, itemName: i.name, qty: Number(f.qty.value), total: f.total.value === '' ? null : Number(f.total.value), by: S.session.name, store: f.store.value.trim(), note: f.note.value.trim(), recordedAt: new Date().toISOString(), office: offOf(i) };
    p.trip = p.id;
    closeModal();
    send('addPurchases', { purchases: [p] }, (d) => d.purchases.push(p));
    toast('Purchase recorded');
  });
}

/* ---------- Settings ---------- */

function pageSettings() {
  const users = S.data.users || [];
  const checks = OD().checks.slice().sort((a, b) => (b.date + (b.recordedAt || '')).localeCompare(a.date + (a.recordedAt || ''))).slice(0, 25);
  return `<div class="two-col">
    <div class="stack">
      <section class="panel">
        <div class="panel-head"><h2>Appearance</h2></div>
        <div class="set-row"><span>Theme</span>${themeToggle()}</div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>Team accounts</h2>${adm(`<button class="btn small" data-user="">${icon('plus')}Add</button>`)}</div>
        <div class="log-list">${users
          .map(
            (u) => `<button class="log user ${u.active === 'NO' ? 'off' : ''}" ${isAdmin() || u.id === S.session.id ? `data-user="${esc(u.id)}"` : 'disabled'}><span class="avatar">${esc((u.name || '?')[0])}</span><div class="l-body"><div class="l-name">${esc(u.name)}${u.id === S.session.id ? ' <span class="muted">(you)</span>' : ''}</div><div class="l-meta">@${esc(u.id)} · ${u.role === 'admin' ? 'All offices' : esc(userOfficeIds(u).map(officeName).join(', '))}${u.active === 'NO' ? ' · deactivated' : ''}</div></div><span class="pill ${u.role === 'admin' ? 'role-admin' : 'role-member'}">${u.role === 'admin' ? 'Admin' : 'Member'}</span></button>`
          )
          .join('')}</div>
        <p class="hint pad"><b>Admin</b>: all offices, accounts, offices list and receipt template. <b>Member</b>: only their own office — stock checks, shopping, items and fixing wrong entries. ${isAdmin() ? 'Tap a person to change their role or office.' : 'Tap your own name to change your password.'}</p>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>Sync</h2></div>
        <p class="pad">${DEMO ? 'Demo mode: data is saved in this browser only. Set <code>sheetsUrl</code> in config.js to connect the spreadsheet.' : 'Connected to Google Sheets.'}</p>
        <p class="muted small pad">Last updated: ${S.lastSync ? new Date(S.lastSync).toLocaleString('en-GB') : '–'}${S.outbox.length ? ` · ${S.outbox.length} change(s) waiting` : ''}</p>
        ${DEMO ? '<div class="pad"><button class="btn small" data-act="resetDemo">Reset demo data</button></div>' : `<div class="pad"><button class="btn small" data-act="testConn">Test connection</button><p class="small conn" id="conn-result">${lastError ? 'Last problem: ' + esc(lastError) : ''}</p></div>`}
      </section>
      <button class="btn block danger-outline" data-act="signOut">${icon('out')}Sign out</button>
    </div>
    <section class="panel">
      <div class="panel-head"><h2>Stock check history</h2></div>
      <p class="hint pad">Delete an entry if a number was typed wrong.</p>
      <div class="log-list">${checks
        .map(
          (c) => `<div class="log"><div class="l-body"><div class="l-name">${esc(c.itemName)} — <b>${n1(c.qty)}</b> left</div><div class="l-meta">${fdate(c.date, true)} · ${esc(c.by || '')}</div></div>
          <button class="icon-btn danger" data-delcheck="${esc(c.id)}" title="Delete">${icon('trash')}</button></div>`
        )
        .join('') || '<div class="empty">No checks yet.</div>'}</div>
    </section>
  </div>`;
}

function userForm(id) {
  const u = (S.data.users || []).find((x) => x.id === id);
  const isNew = !u;
  const self = u && u.id === S.session.id;
  modal(
    isNew ? 'Add account' : self ? 'My account' : 'Edit account',
    `<form id="f-user" class="form">
      <label class="field"><span>Name</span><input name="uname" value="${esc(u ? u.name : '')}" required maxlength="60"></label>
      <label class="field"><span>Login ID</span><input name="userid" value="${esc(u ? u.id : '')}" ${isNew ? '' : 'readonly'} required pattern="[a-zA-Z0-9._\\-]{3,40}" autocapitalize="off" autocomplete="off" title="At least 3 letters or numbers, no spaces"></label>
      <label class="field"><span>${isNew ? 'Password' : 'New password'}</span><input name="pw" type="password" minlength="6" ${isNew ? 'required' : 'placeholder="Leave empty to keep the current one"'} autocomplete="new-password"></label>
      ${isAdmin() && !self ? `<label class="field"><span>Role</span><select name="role"><option value="member" ${!u || u.role !== 'admin' ? 'selected' : ''}>Member — check stock, shop, record purchases</option><option value="admin" ${u && u.role === 'admin' ? 'selected' : ''}>Admin — also manages items, accounts and template</option></select></label>` : ''}
      ${isAdmin() && !self ? `<div class="field office-pick"><span>Office access <small>(members only see these offices; admins see all)</small></span>${offices()
        .map((o) => `<label class="check"><input type="checkbox" name="off" value="${esc(o.id)}" ${(u ? userOfficeIds(u) : [curOffice().id]).includes(o.id) ? 'checked' : ''}> ${esc(o.name)}</label>`)
        .join('')}</div>` : ''}
      ${isNew || self ? '' : `<label class="check"><input type="checkbox" name="active" ${u.active !== 'NO' ? 'checked' : ''}> Account active (untick to block sign-in)</label>`}
      <p class="hint">${isNew ? 'Share the login ID and password with the person. They can change the password later.' : 'Passwords need at least 6 characters.'}</p>
      <button class="btn primary block big" type="submit">Save</button>
    </form>`
  );
  $('#f-user').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const tid = f.userid.value.trim().toLowerCase();
    if (isNew && (S.data.users || []).some((x) => x.id === tid)) return toast('That login ID is taken');
    const target = { id: tid, name: f.uname.value.trim(), active: !isNew && !self && !f.active.checked ? 'NO' : 'YES' };
    if (f.role) target.role = f.role.value;
    if (isAdmin() && !self) {
      target.offices = $$('#f-user input[name=off]:checked').map((x) => x.value).join(',');
      if (target.role !== 'admin' && !target.offices) return toast('Pick at least one office');
    }
    if (f.pw.value) target.hash = await hashPassword(tid, f.pw.value);
    closeModal();
    if (self) S.session.name = target.name;
    send('saveUser', { target }, (d) => {
      const i = d.users.findIndex((x) => x.id === tid);
      const pub = { id: tid, name: target.name, active: target.active };
      if (target.role) pub.role = target.role;
      if (target.offices !== undefined) pub.offices = target.offices;
      else if (i < 0) pub.role = 'member';
      if (i >= 0) Object.assign(d.users[i], pub);
      else d.users.push(pub);
    });
    toast('Account saved');
  });
}

/* ---------- Modal ---------- */

function modal(title, body) {
  $('#modal-root').innerHTML = `<div class="overlay" data-act="overlay"><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="sheet-head"><h2>${esc(title)}</h2><button class="icon-btn" data-act="close" aria-label="Close">${icon('close')}</button></div>
    <div class="sheet-body">${body}</div></div></div>`;
  document.body.classList.add('modal-open');
}
function closeModal() {
  receiptKey = null;
  $('#modal-root').innerHTML = '';
  document.body.classList.remove('modal-open');
}

/* ---------- Sign in ---------- */

let setupMode = false;

function renderLogin(app) {
  app.innerHTML = `<div class="login">
    <div class="login-card">
      <img src="./icons/icon-192.png" alt="" class="login-logo">
      <h1>Office Stock</h1>
      <p class="muted">Track supplies, weekly checks and shopping.</p>
      ${setupMode
        ? `<p class="hint">The spreadsheet is empty. Create the first account to begin.</p>
        <form id="f-setup" class="form">
          <label class="field"><span>Your name</span><input name="uname" required></label>
          <label class="field"><span>Login ID</span><input name="userid" required pattern="[a-zA-Z0-9._\\-]{3,40}" autocapitalize="off" title="At least 3 letters or numbers, no spaces"></label>
          <label class="field"><span>Password</span><input name="pw" type="password" minlength="6" required autocomplete="new-password"></label>
          <button class="btn primary block big" type="submit">Create account & sign in</button>
        </form>`
        : `<form id="f-login" class="form">
          <label class="field"><span>Login ID</span><input name="userid" required autocapitalize="off" autocomplete="username"></label>
          <label class="field"><span>Password</span><input name="pw" type="password" required autocomplete="current-password"></label>
          <button class="btn primary block big" type="submit">Sign in</button>
        </form>
        ${DEMO ? '<p class="demo-note">Demo mode · ID <b>demo</b> · password <b>demo123</b></p>' : ''}`}
      <p class="login-err" id="login-err"></p>
      <div class="login-theme">${themeToggle()}</div>
    </div>
  </div>`;
  const err = (t) => ($('#login-err').textContent = t);
  const fl = $('#f-login');
  if (fl)
    fl.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = fl.userid.value.trim().toLowerCase();
      const btn = fl.querySelector('button');
      btn.disabled = true;
      btn.textContent = 'Checking…';
      try {
        const hash = await hashPassword(id, fl.pw.value);
        const res = await api('login', { auth: { id, hash } });
        if (!res.ok) throw new Error(res.error === 'AUTH' ? 'Wrong login ID or password.' : res.error);
        signIn(res, hash);
      } catch (ex) {
        err(ex.message === 'Failed to fetch' ? 'Cannot connect. Check your internet.' : ex.message);
        btn.disabled = false;
        btn.textContent = 'Sign in';
      }
    });
  const fs = $('#f-setup');
  if (fs)
    fs.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = fs.userid.value.trim().toLowerCase();
      try {
        const hash = await hashPassword(id, fs.pw.value);
        const res = await api('setup', { user: { id, name: fs.uname.value.trim(), hash } });
        if (!res.ok) throw new Error(res.error);
        setupMode = false;
        signIn(res, hash);
      } catch (ex) {
        err(ex.message);
      }
    });
}

function signIn(res, hash) {
  S.session = { id: res.user.id, name: res.user.name, role: res.user.role || 'admin', offices: res.user.offices || null, hash };
  S.data = Object.assign(EMPTY(), res.data);
  S.lastSync = new Date().toISOString();
  S.outbox = [];
  view = 'home';
  shopOpen = !!S.shop;
  save();
  render();
}

function signOut(msg) {
  S.session = null;
  S.outbox = [];
  S.data = EMPTY();
  S.shop = null;
  S.draft = null;
  save();
  closeModal();
  render();
  if (msg) toast(msg);
  checkSetup();
}

async function checkSetup() {
  if (DEMO) {
    const db = demoDb();
    if (!db.users.length) {
      db.users.push({ id: 'demo', name: 'Demo User', hash: await hashPassword('demo', 'demo123'), active: 'YES', createdAt: '' });
      localStorage.setItem(DB_KEY, JSON.stringify(db));
    }
    return;
  }
  try {
    const res = await api('status');
    if (res.ok && !res.hasUsers && !S.session) {
      setupMode = true;
      render();
    }
  } catch (e) {}
}

/* ------------------------------------------------------------------ */
/* Events                                                             */
/* ------------------------------------------------------------------ */

function go(v) {
  view = v;
  fabOpen = false;
  query = '';
  catFilter = 'All';
  closeModal();
  render();
  window.scrollTo(0, 0);
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('button, [data-toggle], [data-act="overlay"], tr[data-item], li[data-item]');
  if (!t) return;
  const d = t.dataset;
  if (d.act === 'overlay') {
    if (e.target === t) closeModal();
    return;
  }
  if (d.view) return go(d.view);
  if (d.themeSet) {
    S.theme = d.themeSet;
    save();
    return render();
  }
  if (d.cat) {
    catFilter = t.classList.contains('cat-card') && catFilter === d.cat ? 'All' : d.cat;
    render();
    if (t.classList.contains('cat-card')) $('#stock') && $('#stock').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  if (d.jump) {
    if (view !== 'home') go('home');
    if (d.jump === 'ok' && !showOk) {
      showOk = true;
      render();
    }
    const el = $('#g-' + d.jump);
    if (el && el.offsetParent) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    else if ($('#stock')) $('#stock').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  if (d.receipt) return openReceipt(d.receipt);
  if (d.office) {
    S.office = d.office;
    save();
    closeModal();
    query = '';
    catFilter = 'All';
    render();
    toast('Now viewing ' + officeName(d.office));
    return;
  }
  if (d.item) return detail(d.item);
  if (d.edit) return itemForm(d.edit);
  if (d.buy !== undefined) return purchaseForm(d.buy, Number(d.qty) || '');
  if (d.user !== undefined) return userForm(d.user);
  if (d.toggle) return shopToggle(d.toggle);
  if (d.shopstep) return shopStep(d.id, Number(d.shopstep));
  if (d.pick) {
    S.shop.list.push({ itemId: d.pick, qty: calc(itemById(d.pick)).toBuy || 1, done: false });
    save();
    closeModal();
    return render();
  }
  if (d.step) {
    const inp = $(`[data-qty="${CSS.escape(d.id)}"]`);
    let v;
    if (inp.value === '') {
      const m = calc(itemById(d.id));
      v = m.last ? Number(m.last.qty) : 0; // first tap starts from the last count
    } else v = Math.max(0, Number(inp.value) + Number(d.step));
    inp.value = v;
    return setDraft(d.id, String(v));
  }
  if (d.delpurchase) {
    const p = S.data.purchases.find((x) => x.id === d.delpurchase);
    if (p && confirm(`Delete purchase "${p.itemName}" (+${p.qty}) from ${fdate(p.date, true)}?`)) send('deletePurchase', { id: p.id }, (dt) => (dt.purchases = dt.purchases.filter((x) => x.id !== p.id)));
    return;
  }
  if (d.delcheck) {
    const c = S.data.checks.find((x) => x.id === d.delcheck);
    if (c && confirm(`Delete check "${c.itemName}" (${c.qty} left) from ${fdate(c.date, true)}?`)) send('deleteCheck', { id: c.id }, (dt) => (dt.checks = dt.checks.filter((x) => x.id !== c.id)));
    return;
  }
  switch (d.act) {
    case 'close':
      return closeModal();
    case 'editTpl':
      return editTemplate();
    case 'testConn':
      return testConnection();
    case 'retryNow':
      return flush();
    case 'pickOffice':
      return pickOffice();
    case 'manageOffices':
      return manageOffices();
    case 'resetTpl':
      if (confirm('Restore the default receipt words? Bank details will be removed.')) {
        const back = receiptKey;
        closeModal();
        const key = tplKey();
        send('saveSetting', { key, value: '{}' }, (d) => (d.settings = Object.assign({}, d.settings, { [key]: '{}' })));
        if (back) openReceipt(back);
      }
      return;
    case 'printReceipt':
      return window.print();
    case 'copyReceipt': {
      const txt = receiptText(receiptKey);
      if (navigator.clipboard) navigator.clipboard.writeText(txt).then(() => toast('Receipt copied'), () => toast('Could not copy'));
      return;
    }
    case 'fab':
      fabOpen = !fabOpen;
      return render();
    case 'refresh':
      return reload(false);
    case 'toggleTheme':
      S.theme = isDark() ? 'light' : 'dark';
      save();
      return render();
    case 'toggleOk':
      showOk = !showOk;
      return render();
    case 'startCheck':
      return go('check');
    case 'saveCheck':
      return saveCheck();
    case 'clearCheck':
      if (S.draft && Object.keys(S.draft.values).length && confirm('Clear all numbers entered so far?')) {
        S.draft = null;
        save();
        render();
      }
      return;
    case 'newItem':
      if (fabOpen) {
        fabOpen = false;
        render();
      }
      return itemForm('');
    case 'newPurchase':
      if (fabOpen) {
        fabOpen = false;
        render();
      }
      return purchaseForm('', '');
    case 'detail':
      return detail(d.id);
    case 'openRef':
      return openRef();
    case 'startShop':
      return startShop();
    case 'openShop':
      if (S.shop && S.shop.office) S.office = S.shop.office;
      shopOpen = true;
      return render();
    case 'exitShop':
      shopOpen = false;
      return render();
    case 'cancelShop':
      if (confirm('Cancel this shopping trip? Nothing will be recorded.')) {
        S.shop = null;
        shopOpen = false;
        save();
        render();
      }
      return;
    case 'peekStock':
      return peekStock();
    case 'shopAdd':
      return shopAdd();
    case 'finishShop':
      return finishShop();
    case 'copyList':
      return copyList();
    case 'signOut':
      if (!S.outbox.length || confirm('Some changes are not sent yet. Sign out anyway?')) signOut();
      return;
    case 'resetDemo':
      if (confirm('Reset all demo data?')) {
        localStorage.removeItem(DB_KEY);
        signOut('Demo data reset');
      }
      return;
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if ($('#modal-root').innerHTML) closeModal();
    else if (fabOpen) {
      fabOpen = false;
      render();
    }
  }
  if (e.key === 'Enter' && e.target.matches && e.target.matches('tr[data-item]')) detail(e.target.dataset.item);
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.qty) return setDraft(t.dataset.qty, t.value);
  const k = t.dataset.input;
  if (k === 'pick') {
    const q = t.value.toLowerCase();
    $$('.pick').forEach((b) => (b.hidden = !b.dataset.name.includes(q)));
    return;
  }
  if (k === 'query' || k === 'checkQuery') {
    if (k === 'query') query = t.value;
    else checkQuery = t.value;
    const pos = t.selectionStart;
    render();
    const n = $(`[data-input="${k}"]`);
    if (n) {
      n.focus();
      try {
        n.setSelectionRange(pos, pos);
      } catch (ex) {}
    }
  }
  if (k === 'checkDate') {
    S.draft.date = t.value || today();
    save();
  }
});

window.addEventListener('online', () => flush());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') reload(true);
});
setInterval(() => {
  if (document.visibilityState === 'visible') S.outbox.length ? flush() : reload(true);
}, 120000);

/* ------------------------------------------------------------------ */
/* Start                                                              */
/* ------------------------------------------------------------------ */

load();
shopOpen = !!S.shop; // reopen shopping mode if a trip is in progress
render();
if (S.session) reload(true);
else checkSetup();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js').catch(() => {});
