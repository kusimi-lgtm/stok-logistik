/**
 * Office Stock — Google Apps Script backend (v2)
 *
 * Setup:
 * 1. Create a new Google Spreadsheet (e.g. "Office Stock Data").
 * 2. Extensions → Apps Script. Clear the editor, paste ALL of this file, click Save.
 * 3. Deploy → New deployment → Web app
 *      Execute as: Me
 *      Who has access: Anyone
 * 4. Copy the Web App URL (…/exec) into config.js (sheetsUrl).
 *
 * After changing this file: Deploy → Manage deployments → ✏️ Edit →
 * Version: New version → Deploy (the URL stays the same).
 *
 * Tabs are created automatically: Items, Stock Checks, Purchases, Users, Settings.
 * You can read them in the spreadsheet any time; edit data through the app so
 * IDs and date formats stay consistent.
 *
 * Offices: items, checks and purchases belong to one office. The office list
 * lives in the Settings tab (key "offices"); rows with no office belong to the
 * first office.
 *
 * Roles: "admin" sees every office and manages accounts, offices and the
 * receipt template. "member" works only in the offices an admin assigned
 * (Users tab, "Offices" column): stock checks, shopping, items, and fixing
 * wrong entries. If nobody is marked admin, the first account is the admin.
 *
 * Security: every request is checked against the user ID + password hash.
 * Plain passwords are never sent or stored.
 */

const TABS = {
  items: {
    name: 'Items',
    headers: ['ID', 'Name', 'Category', 'Unit', 'Min Stock', 'Ideal Stock', 'Unit Price', 'Location', 'Store', 'Active', 'Updated By', 'Updated At', 'Office'],
    keys: ['id', 'name', 'category', 'unit', 'minStock', 'idealStock', 'price', 'location', 'store', 'active', 'updatedBy', 'updatedAt', 'office'],
  },
  checks: {
    name: 'Stock Checks',
    headers: ['ID', 'Date', 'Item ID', 'Item Name', 'Qty Left', 'Checked By', 'Recorded At', 'Office'],
    keys: ['id', 'date', 'itemId', 'itemName', 'qty', 'by', 'recordedAt', 'office'],
  },
  purchases: {
    name: 'Purchases',
    headers: ['ID', 'Date', 'Item ID', 'Item Name', 'Qty', 'Total Price', 'Bought By', 'Store', 'Note', 'Recorded At', 'Trip ID', 'Office'],
    keys: ['id', 'date', 'itemId', 'itemName', 'qty', 'total', 'by', 'store', 'note', 'recordedAt', 'trip', 'office'],
  },
  settings: {
    name: 'Settings',
    headers: ['Key', 'Value', 'Updated By', 'Updated At'],
    keys: ['key', 'value', 'updatedBy', 'updatedAt'],
  },
  users: {
    name: 'Users',
    headers: ['ID', 'Name', 'Password Hash', 'Active', 'Created At', 'Role', 'Offices'],
    keys: ['id', 'name', 'hash', 'active', 'createdAt', 'role', 'offices'],
  },
};

const NUMBER_KEYS = ['minStock', 'idealStock', 'price', 'qty', 'total'];

/* ------------------------------------------------------------------------ */
/* Tables                                                                   */
/* ------------------------------------------------------------------------ */

function tab(key) {
  if (SHEETS[key]) return SHEETS[key];
  const def = TABS[key];
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(def.name);
  if (!sh) {
    sh = ss.insertSheet(def.name);
    sh.getRange(1, 1, 1, def.headers.length).setValues([def.headers]).setFontWeight('bold').setBackground('#e8eef9');
    sh.setFrozenRows(1);
    // Keep IDs, dates and names as plain text so Sheets does not convert them
    sh.getRange('A:D').setNumberFormat('@');
  } else if (sh.getLastColumn() < def.headers.length) {
    // A newer version added columns: write their headers
    sh.getRange(1, 1, 1, def.headers.length).setValues([def.headers]).setFontWeight('bold').setBackground('#e8eef9');
  }
  SHEETS[key] = sh;
  return sh;
}

function fmtDate(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return String(v || '');
}

// Tables read during one request are kept here, so a request reads each tab once
let MEMO = {};
let SHEETS = {};

function readTable(key) {
  if (!MEMO[key]) MEMO[key] = readTableRaw(key);
  return MEMO[key].map((r) => Object.assign({}, r));
}

function readTableRaw(key) {
  const def = TABS[key];
  const sh = tab(key);
  const last = sh.getLastRow();
  if (last < 2) return [];
  const values = sh.getRange(2, 1, last - 1, def.keys.length).getValues();
  const rows = [];
  values.forEach((r, i) => {
    if (r[0] === '' || r[0] === null) return;
    const o = { _row: i + 2 };
    def.keys.forEach((k, j) => {
      let v = r[j];
      if (k === 'date') v = fmtDate(v);
      else if (v instanceof Date) v = v.toISOString();
      else if (NUMBER_KEYS.indexOf(k) >= 0) v = v === '' ? null : Number(v);
      else v = String(v);
      o[k] = v;
    });
    rows.push(o);
  });
  return rows;
}

function toRow(key, obj) {
  return TABS[key].keys.map((k) => (obj[k] === undefined || obj[k] === null ? '' : obj[k]));
}

function appendRows(key, objs) {
  if (!objs.length) return;
  delete MEMO[key];
  const sh = tab(key);
  const data = objs.map((o) => toRow(key, o));
  sh.getRange(sh.getLastRow() + 1, 1, data.length, data[0].length).setValues(data);
}

function updateRow(key, row, obj) {
  delete MEMO[key];
  const data = [toRow(key, obj)];
  tab(key).getRange(row, 1, 1, data[0].length).setValues(data);
}

function deleteById(key, id) {
  const found = readTable(key).find((r) => r.id === id);
  if (found) {
    tab(key).deleteRow(found._row);
    delete MEMO[key];
  }
  return !!found;
}

function clean(o) {
  const c = {};
  Object.keys(o).forEach((k) => {
    if (k !== '_row' && k !== 'hash') c[k] = o[k];
  });
  return c;
}

function cleanOffices(v, offices) {
  const ids = offices.map((o) => o.id);
  return String(v || '').split(',').map((x) => x.trim()).filter((x) => ids.indexOf(x) >= 0).join(',');
}

function str(v, max) {
  return String(v === undefined || v === null ? '' : v).trim().slice(0, max || 200);
}

function num(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  return isFinite(n) ? n : null;
}

/* ------------------------------------------------------------------------ */
/* Auth                                                                     */
/* ------------------------------------------------------------------------ */

function withRoles(users) {
  const anyAdmin = users.some((u) => u.role === 'admin');
  return users.map((u, i) => Object.assign(u, { role: u.role === 'admin' || (!anyAdmin && i === 0) ? 'admin' : 'member' }));
}

function authenticate(auth) {
  if (!auth || !auth.id || !auth.hash) return null;
  const u = withRoles(readTable('users')).find(
    (x) => x.id.toLowerCase() === String(auth.id).toLowerCase() && x.hash === auth.hash && x.active !== 'NO'
  );
  if (!u) return null;
  const offices = getOffices();
  return { id: u.id, name: u.name, role: u.role, offices: userOffices(u, offices) };
}

const ADMIN_ONLY = ['saveSetting'];

const DEFAULT_OFFICES = [
  { id: 'ach', name: 'Atelier Creative House' },
  { id: 'ccs', name: 'Constella Creative Space' },
];
function getOffices() {
  try {
    const o = JSON.parse(readSettings().offices || 'null');
    if (Array.isArray(o) && o.length) return o;
  } catch (e) {}
  return DEFAULT_OFFICES;
}
function officeOf(row, offices) {
  return row.office || offices[0].id;
}
/** Offices a user may work in. Admins: all. Members: those assigned, else the first. */
function userOffices(u, offices) {
  const all = offices.map((o) => o.id);
  if (u.role === 'admin') return all;
  const mine = String(u.offices || '').split(',').map((x) => x.trim()).filter((x) => all.indexOf(x) >= 0);
  return mine.length ? mine : [all[0]];
}

/* ------------------------------------------------------------------------ */
/* Actions                                                                  */
/* ------------------------------------------------------------------------ */

function loadAll(user) {
  const offices = getOffices();
  const allowed = user ? user.offices : offices.map((o) => o.id);
  const mine = (r) => allowed.indexOf(officeOf(r, offices)) >= 0;
  const fill = (r) => Object.assign(r, { office: officeOf(r, offices) });
  const users = withRoles(readTable('users')).map(clean);
  return {
    items: readTable('items').filter(mine).map(clean).map(fill),
    checks: readTable('checks').filter(mine).map(clean).map(fill),
    purchases: readTable('purchases').filter(mine).map(clean).map(fill),
    users: user && user.role !== 'admin' ? users.filter((u) => u.role === 'admin' || userOffices(u, offices).some((o) => allowed.indexOf(o) >= 0)) : users,
    settings: readSettings(),
    offices: offices,
  };
}

function readSettings() {
  const o = {};
  readTable('settings').forEach((r) => (o[r.key] = r.value));
  return o;
}

function cleanPurchase(b, user, now) {
  return {
    id: str(b.id, 40),
    date: str(b.date, 10),
    itemId: str(b.itemId, 40),
    itemName: str(b.itemName, 80),
    qty: num(b.qty),
    total: num(b.total),
    by: user.name,
    store: str(b.store, 60),
    note: str(b.note, 300),
    recordedAt: str(b.recordedAt, 30) || now,
    trip: str(b.trip, 40),
  };
}

function handle(p) {
  const action = p.action;
  const now = new Date().toISOString();

  if (action === 'status') return { ok: true, hasUsers: readTable('users').length > 0 };

  if (action === 'setup') {
    // Only works once: creates the first account while the Users tab is empty
    if (readTable('users').length > 0) return { ok: false, error: 'ALREADY_SET_UP' };
    const id = str(p.user && p.user.id, 40).toLowerCase();
    const name = str(p.user && p.user.name, 60);
    const hash = str(p.user && p.user.hash, 100);
    if (!id || !name || hash.length < 32) return { ok: false, error: 'MISSING_DATA' };
    appendRows('users', [{ id: id, name: name, hash: hash, active: 'YES', createdAt: now, role: 'admin' }]);
    return { ok: true, user: { id: id, name: name, role: 'admin', offices: getOffices().map((o) => o.id) }, data: loadAll() };
  }

  const user = authenticate(p.auth);
  if (!user) return { ok: false, error: 'AUTH' };

  if (action === 'login' || action === 'load') return { ok: true, version: 6, user: user, data: loadAll(user) };
  if (ADMIN_ONLY.indexOf(action) >= 0 && user.role !== 'admin') return { ok: false, error: 'ADMIN_ONLY' };
  const offices = getOffices();
  const can = (officeId) => user.offices.indexOf(officeId || offices[0].id) >= 0;

  if (action === 'saveItem') {
    const it = p.item || {};
    const id = str(it.id, 40);
    const name = str(it.name, 80);
    if (!id || !name) return { ok: false, error: 'MISSING_DATA' };
    const found0 = readTable('items').find((r) => r.id === id);
    const office = str(it.office, 40) || (found0 ? officeOf(found0, offices) : offices[0].id);
    if (!can(office) || (found0 && !can(officeOf(found0, offices)))) return { ok: false, error: 'OTHER_OFFICE' };
    const obj = {
      office: office,
      id: id,
      name: name,
      category: str(it.category, 40),
      unit: str(it.unit, 30),
      minStock: num(it.minStock),
      idealStock: num(it.idealStock),
      price: num(it.price),
      location: str(it.location, 60),
      store: str(it.store, 60),
      active: it.active === 'NO' ? 'NO' : 'YES',
      updatedBy: user.name,
      updatedAt: now,
    };
    const found = found0;
    if (found) updateRow('items', found._row, obj);
    else appendRows('items', [obj]);
    return { ok: true };
  }

  if (action === 'addChecks') {
    const existing = {};
    readTable('checks').forEach((r) => (existing[r.id] = true));
    const rows = (p.checks || [])
      .filter((c) => c && c.id && !existing[c.id] && num(c.qty) !== null && can(str(c.office, 40)))
      .map((c) => ({
        office: str(c.office, 40) || offices[0].id,
        id: str(c.id, 40),
        date: str(c.date, 10),
        itemId: str(c.itemId, 40),
        itemName: str(c.itemName, 80),
        qty: num(c.qty),
        by: user.name,
        recordedAt: str(c.recordedAt, 30) || now,
      }));
    appendRows('checks', rows);
    return { ok: true, added: rows.length };
  }

  if (action === 'addPurchases') {
    const existing = {};
    readTable('purchases').forEach((r) => (existing[r.id] = true));
    const rows = (p.purchases || [])
      .filter((b) => b && b.id && !existing[b.id] && num(b.qty) !== null && can(str(b.office, 40)))
      .map((b) => Object.assign(cleanPurchase(b, user, now), { office: str(b.office, 40) || offices[0].id }));
    appendRows('purchases', rows);
    return { ok: true, added: rows.length };
  }

  if (action === 'saveSetting') {
    const key = str(p.key, 40);
    if (!key) return { ok: false, error: 'MISSING_DATA' };
    const obj = { key: key, value: str(p.value, 20000), updatedBy: user.name, updatedAt: now };
    const found = readTable('settings').find((r) => r.key === key);
    if (found) updateRow('settings', found._row, obj);
    else appendRows('settings', [obj]);
    return { ok: true };
  }

  if (action === 'deleteCheck' || action === 'deletePurchase') {
    const key = action === 'deleteCheck' ? 'checks' : 'purchases';
    const row = readTable(key).find((r) => r.id === str(p.id, 40));
    if (row && !can(officeOf(row, offices))) return { ok: false, error: 'OTHER_OFFICE' };
    return { ok: true, deleted: deleteById(key, str(p.id, 40)) };
  }

  if (action === 'saveUser') {
    const u = p.target || {};
    const id = str(u.id, 40).toLowerCase();
    if (!id) return { ok: false, error: 'MISSING_DATA' };
    // Write the implicit first admin down before roles change
    const raw = readTable('users');
    if (raw.length && !raw.some((r) => r.role === 'admin')) updateRow('users', raw[0]._row, Object.assign({}, raw[0], { role: 'admin' }));
    const users = withRoles(readTable('users'));
    const found = users.find((r) => r.id.toLowerCase() === id);
    const self = id === user.id.toLowerCase();
    const isAdmin = user.role === 'admin';
    if (!isAdmin && !self) return { ok: false, error: 'ADMIN_ONLY' };
    if (found) {
      const active = isAdmin ? (u.active === 'NO' ? 'NO' : 'YES') : found.active;
      if (active === 'NO' && self) return { ok: false, error: 'CANNOT_DEACTIVATE_SELF' };
      // Only admins change roles, and never their own (so there is always an admin)
      const role = isAdmin && !self && (u.role === 'admin' || u.role === 'member') ? u.role : found.role;
      updateRow('users', found._row, {
        id: found.id,
        name: str(u.name, 60) || found.name,
        hash: u.hash ? str(u.hash, 100) : found.hash,
        active: active,
        createdAt: found.createdAt,
        role: role,
        offices: isAdmin && !self && u.offices !== undefined ? cleanOffices(u.offices, offices) : found.offices,
      });
    } else {
      if (!isAdmin) return { ok: false, error: 'ADMIN_ONLY' };
      if (!u.hash || !str(u.name, 60)) return { ok: false, error: 'MISSING_DATA' };
      appendRows('users', [{ id: id, name: str(u.name, 60), hash: str(u.hash, 100), active: 'YES', createdAt: now, role: u.role === 'admin' ? 'admin' : 'member', offices: cleanOffices(u.offices, offices) }]);
    }
    return { ok: true };
  }

  return { ok: false, error: 'UNKNOWN_ACTION' };
}

/* ------------------------------------------------------------------------ */
/* Endpoint                                                                 */
/* ------------------------------------------------------------------------ */

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

const READ_ONLY = ['status', 'login', 'load'];

function doPost(e) {
  MEMO = {};
  SHEETS = {};
  let payload;
  try {
    payload = JSON.parse(e.postData.contents);
  } catch (err) {
    return reply({ ok: false, error: 'BAD_REQUEST' });
  }
  // Reading needs no lock, so refreshes never queue behind someone saving
  if (READ_ONLY.indexOf(payload.action) >= 0) {
    try {
      return reply(handle(payload));
    } catch (err) {
      return reply({ ok: false, error: String(err), retry: true });
    }
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(28000)) return reply({ ok: false, error: 'BUSY', retry: true });
  try {
    return reply(handle(payload));
  } catch (err) {
    return reply({ ok: false, error: String(err), retry: true });
  } finally {
    try {
      lock.releaseLock();
    } catch (err) {}
  }
}

function doGet() {
  return reply({ ok: true, app: 'Office Stock', version: 6 });
}
