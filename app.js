/* Stok Logistik Kantor — aplikasi (v1)
   Data disimpan di Google Sheets lewat Apps Script (lihat google-apps-script/Code.gs).
   Perhitungan status, perkiraan habis, dan saran beli dikerjakan di sini. */
'use strict';

const CFG = window.STOK_CONFIG || {};
const DEMO = !CFG.sheetsUrl;
const KEY = DEMO ? 'stok-demo' : 'stok';
const KATEGORI = ['Kebersihan', 'Pantry', 'ATK', 'Dapur & Rumah Tangga', 'Lainnya'];
const STATUS = {
  beli: { label: 'Beli', cls: 'st-beli', urut: 0 },
  menipis: { label: 'Menipis', cls: 'st-menipis', urut: 1 },
  belum: { label: 'Belum dicek', cls: 'st-belum', urut: 2 },
  aman: { label: 'Aman', cls: 'st-aman', urut: 3 },
};

/* ------------------------------------------------------------------ */
/* Utilitas                                                           */
/* ------------------------------------------------------------------ */

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
const esc = (s) =>
  String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const fmtNum = (n, d = 0) => (n === null || n === undefined || isNaN(n) ? '–' : Number(n).toLocaleString('id-ID', { maximumFractionDigits: d }));
const fmtRp = (n) => 'Rp' + Math.round(n || 0).toLocaleString('id-ID');
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function fmtTgl(s, tahun) {
  if (!s) return '–';
  const [y, m, d] = s.split('-').map(Number);
  return `${d} ${BULAN[m - 1]}${tahun ? ' ' + y : ''}`;
}
function hariAntara(a, b) {
  return (Date.parse(b + 'T00:00:00') - Date.parse(a + 'T00:00:00')) / 86400000;
}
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

/* ------------------------------------------------------------------ */
/* Penyimpanan lokal                                                  */
/* ------------------------------------------------------------------ */

const S = {
  session: null, // { id, nama, hash }
  data: { barang: [], cek: [], beli: [], pengguna: [] },
  outbox: [], // perubahan yang belum terkirim
  lastSync: null,
  draftCek: {}, // { tanggal, isi: { barangId: angka } }
};
function load() {
  try {
    Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}'));
  } catch (e) {}
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ session: S.session, data: S.data, outbox: S.outbox, lastSync: S.lastSync, draftCek: S.draftCek }));
  } catch (e) {}
}

/* ------------------------------------------------------------------ */
/* Server (Apps Script) dan server demo                               */
/* ------------------------------------------------------------------ */

async function api(action, payload = {}) {
  const body = Object.assign({ action }, payload);
  if (S.session && !body.auth) body.auth = { id: S.session.id, hash: S.session.hash };
  if (DEMO) return demoApi(JSON.parse(JSON.stringify(body)));
  const res = await fetch(CFG.sheetsUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

/* Mode demo: meniru Code.gs, data disimpan di browser ini saja. */
function demoDb() {
  let db = null;
  try {
    db = JSON.parse(localStorage.getItem('stok-demo-db'));
  } catch (e) {}
  if (!db) db = demoSeed();
  return db;
}
function demoSeed() {
  const items = [
    ['Sabun cuci piring', 'Kebersihan', 'botol', 2, 6, 15000, 'Lemari dapur', 'Minimarket', 4, 2],
    ['Sabun cuci tangan', 'Kebersihan', 'botol refill', 1, 4, 18000, 'Lemari dapur', 'Minimarket', 2, 1],
    ['Cairan pel lantai', 'Kebersihan', 'botol', 1, 3, 20000, 'Gudang kecil', 'Minimarket', 2, 2],
    ['Tisu toilet', 'Kebersihan', 'gulung', 4, 12, 5000, 'Gudang kecil', 'Minimarket', 10, 3],
    ['Tisu wajah', 'Kebersihan', 'pak', 3, 10, 12000, 'Gudang kecil', 'Minimarket', 6, 4],
    ['Kantong sampah', 'Kebersihan', 'pak', 1, 4, 10000, 'Gudang kecil', 'Minimarket', 3, 2],
    ['Galon air minum', 'Pantry', 'galon', 2, 5, 20000, 'Dapur', 'Depot air', 3, 3],
    ['Kopi sachet', 'Pantry', 'renceng', 1, 4, 15000, 'Lemari pantry', 'Minimarket', 3, 2],
    ['Teh celup', 'Pantry', 'kotak', 1, 3, 8000, 'Lemari pantry', 'Minimarket', 2, 2],
    ['Gula pasir', 'Pantry', 'kg', 1, 3, 17000, 'Lemari pantry', 'Minimarket', 2, 1],
    ['Kertas HVS A4', 'ATK', 'rim', 1, 4, 55000, 'Rak ATK', 'Toko ATK', 3, 1],
    ['Tinta printer hitam', 'ATK', 'botol', 1, 2, 90000, 'Rak ATK', 'Toko ATK', 1, 1],
    ['Baterai AA', 'ATK', 'pak', 1, 2, 25000, 'Rak ATK', 'Toko ATK', null, 2],
  ];
  const d = new Date();
  const ago = (n) => {
    const x = new Date(d.getTime() - n * 86400000);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  };
  const db = { barang: [], cek: [], beli: [], pengguna: [] };
  items.forEach((r, i) => {
    const id = 'b' + (i + 1);
    db.barang.push({ id, nama: r[0], kategori: r[1], satuan: r[2], stokMin: r[3], stokIdeal: r[4], harga: r[5], lokasi: r[6], tempatBeli: r[7], aktif: 'YA', diubahOleh: 'Demo', diubahPada: '' });
    if (r[8] !== null) db.cek.push({ id: 'c1' + i, tanggal: ago(11), barangId: id, namaBarang: r[0], sisa: r[8], oleh: 'Demo', dicatatPada: ago(11) + 'T10:00:00Z' });
    db.cek.push({ id: 'c2' + i, tanggal: ago(4), barangId: id, namaBarang: r[0], sisa: r[9], oleh: 'Demo', dicatatPada: ago(4) + 'T10:00:00Z' });
  });
  db.beli.push({ id: 'p1', tanggal: ago(7), barangId: 'b7', namaBarang: 'Galon air minum', jumlah: 4, hargaTotal: 80000, oleh: 'Demo', tempatBeli: 'Depot air', catatan: '', dicatatPada: ago(7) + 'T10:00:00Z' });
  db.beli.push({ id: 'p2', tanggal: ago(7), barangId: 'b1', namaBarang: 'Sabun cuci piring', jumlah: 2, hargaTotal: 30000, oleh: 'Demo', tempatBeli: 'Minimarket', catatan: '', dicatatPada: ago(7) + 'T10:00:00Z' });
  db.beli.push({ id: 'p3', tanggal: ago(1), barangId: 'b4', namaBarang: 'Tisu toilet', jumlah: 12, hargaTotal: 60000, oleh: 'Demo', tempatBeli: 'Minimarket', catatan: '', dicatatPada: ago(1) + 'T10:00:00Z' });
  return db;
}
async function demoApi(p) {
  await new Promise((r) => setTimeout(r, 250));
  const db = demoDb();
  const now = new Date().toISOString();
  const put = () => localStorage.setItem('stok-demo-db', JSON.stringify(db));
  const all = () => ({ barang: db.barang, cek: db.cek, beli: db.beli, pengguna: db.pengguna.map(({ hash, ...u }) => u) });
  if (p.action === 'status') return { ok: true, hasUsers: db.pengguna.length > 0 };
  if (p.action === 'setup') {
    if (db.pengguna.length) return { ok: false, error: 'SUDAH_ADA_AKUN' };
    db.pengguna.push({ id: p.user.id.toLowerCase(), nama: p.user.nama, hash: p.user.hash, aktif: 'YA', dibuatPada: now });
    put();
    return { ok: true, user: { id: p.user.id.toLowerCase(), nama: p.user.nama }, data: all() };
  }
  const u = db.pengguna.find((x) => p.auth && x.id === String(p.auth.id).toLowerCase() && x.hash === p.auth.hash && x.aktif !== 'TIDAK');
  if (!u) return { ok: false, error: 'AUTH' };
  const user = { id: u.id, nama: u.nama };
  switch (p.action) {
    case 'login':
    case 'load':
      return { ok: true, user, data: all() };
    case 'saveItem': {
      const it = Object.assign({}, p.item, { diubahOleh: u.nama, diubahPada: now });
      const i = db.barang.findIndex((b) => b.id === it.id);
      if (i >= 0) db.barang[i] = it;
      else db.barang.push(it);
      break;
    }
    case 'addChecks':
      p.checks.forEach((c) => {
        if (!db.cek.some((x) => x.id === c.id)) db.cek.push(Object.assign({}, c, { oleh: u.nama }));
      });
      break;
    case 'addPurchase':
      if (!db.beli.some((x) => x.id === p.purchase.id)) db.beli.push(Object.assign({}, p.purchase, { oleh: u.nama }));
      break;
    case 'deleteCheck':
      db.cek = db.cek.filter((x) => x.id !== p.id);
      break;
    case 'deletePurchase':
      db.beli = db.beli.filter((x) => x.id !== p.id);
      break;
    case 'saveUser': {
      const t = p.target;
      const f = db.pengguna.find((x) => x.id === t.id.toLowerCase());
      if (f) {
        if (t.aktif === 'TIDAK' && f.id === u.id) return { ok: false, error: 'TIDAK_BISA_NONAKTIFKAN_DIRI' };
        f.nama = t.nama || f.nama;
        f.aktif = t.aktif === 'TIDAK' ? 'TIDAK' : 'YA';
        if (t.hash) f.hash = t.hash;
      } else db.pengguna.push({ id: t.id.toLowerCase(), nama: t.nama, hash: t.hash, aktif: 'YA', dibuatPada: now });
      break;
    }
    default:
      return { ok: false, error: 'AKSI_TIDAK_DIKENAL' };
  }
  put();
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Sinkron                                                            */
/* ------------------------------------------------------------------ */

let syncing = false;
let syncError = '';

/** Simpan perubahan: langsung tampil di aplikasi, lalu dikirim ke spreadsheet. */
function kirim(action, payload, ubahLokal) {
  ubahLokal(S.data);
  S.outbox.push({ action, payload, id: uid() });
  save();
  render();
  flush();
}

async function flush() {
  if (syncing || !S.session) return;
  syncing = true;
  try {
    while (S.outbox.length) {
      const job = S.outbox[0];
      const res = await api(job.action, job.payload);
      if (!res.ok && res.error === 'AUTH') {
        syncing = false;
        return keluar('Sesi berakhir. Silakan masuk lagi.');
      }
      if (!res.ok) toast('Gagal disimpan: ' + res.error);
      // Password sendiri baru saja diganti: pakai hash baru untuk permintaan berikutnya
      const tg = job.payload && job.payload.target;
      if (res.ok && job.action === 'saveUser' && tg && tg.hash && tg.id === S.session.id) S.session.hash = tg.hash;
      S.outbox.shift();
      save();
    }
    syncError = '';
    await muatUlang(true);
  } catch (e) {
    syncError = 'Offline. Perubahan akan dikirim saat tersambung.';
  } finally {
    syncing = false;
    renderSyncBar();
  }
}

async function muatUlang(diam) {
  if (!S.session) return;
  if (S.outbox.length) return flush();
  try {
    const res = await api('load');
    if (!res.ok) {
      if (res.error === 'AUTH') return keluar('Sesi berakhir. Silakan masuk lagi.');
      throw new Error(res.error);
    }
    S.data = res.data;
    S.session.nama = res.user.nama;
    S.lastSync = new Date().toISOString();
    syncError = '';
    save();
    render();
    if (!diam) toast('Data terbaru sudah dimuat');
  } catch (e) {
    syncError = 'Offline. Menampilkan data terakhir yang tersimpan.';
    renderSyncBar();
  }
}

/* ------------------------------------------------------------------ */
/* Perhitungan stok                                                   */
/* ------------------------------------------------------------------ */

function sesudah(b, c) {
  return b.tanggal > c.tanggal || (b.tanggal === c.tanggal && (b.dicatatPada || '') > (c.dicatatPada || ''));
}

function hitung(item) {
  const cek = S.data.cek
    .filter((c) => c.barangId === item.id)
    .sort((a, b) => (a.tanggal + (a.dicatatPada || '')).localeCompare(b.tanggal + (b.dicatatPada || '')));
  const beli = S.data.beli.filter((b) => b.barangId === item.id);
  const min = Number(item.stokMin) || 0;
  const m = { item, cek, beli, stok: null, pakai: null, habis: null, status: 'belum', saran: 0, biaya: 0, last: null };
  if (!cek.length) return m;
  const last = cek[cek.length - 1];
  m.last = last;
  const masuk = beli.filter((b) => sesudah(b, last)).reduce((s, b) => s + (Number(b.jumlah) || 0), 0);
  m.stok = (Number(last.sisa) || 0) + masuk;
  // Pemakaian rata-rata dari (paling banyak) 4 jarak cek terakhir
  const first = cek[Math.max(0, cek.length - 5)];
  const hari = hariAntara(first.tanggal, last.tanggal);
  if (first !== last && hari > 0) {
    const antara = beli.filter((b) => sesudah(b, first) && !sesudah(b, last)).reduce((s, b) => s + (Number(b.jumlah) || 0), 0);
    m.pakai = Math.max(0, (Number(first.sisa) || 0) + antara - (Number(last.sisa) || 0)) / (hari / 7);
  }
  if (m.pakai > 0) m.habis = m.stok / m.pakai;
  if (m.stok <= 0 || (m.habis !== null && m.habis < 1)) m.status = 'beli';
  else if (m.stok <= min || (m.habis !== null && m.habis < 2)) m.status = 'menipis';
  else m.status = 'aman';
  if (m.status === 'beli' || m.status === 'menipis') {
    // Beli sampai stok ideal, tapi paling sedikit cukup untuk 2 minggu pemakaian
    const ideal = item.stokIdeal !== null && item.stokIdeal !== '' && item.stokIdeal !== undefined ? Number(item.stokIdeal) : min + 1;
    const target = Math.max(ideal, Math.ceil((m.pakai || 0) * 2));
    m.saran = Math.max(0, Math.ceil(target - m.stok));
    m.biaya = m.saran * (Number(item.harga) || 0);
  }
  return m;
}

function semuaMetrik() {
  return S.data.barang
    .filter((b) => b.aktif !== 'TIDAK')
    .map(hitung)
    .sort((a, b) => STATUS[a.status].urut - STATUS[b.status].urut || (a.habis ?? 99) - (b.habis ?? 99) || a.item.nama.localeCompare(b.item.nama));
}

/* ------------------------------------------------------------------ */
/* Tampilan                                                           */
/* ------------------------------------------------------------------ */

let tab = 'stok';
let filter = 'semua';
let cari = '';
let cariCek = '';

const NAV = [
  ['stok', 'Stok', '<path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/>'],
  ['cek', 'Cek Stok', '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8l2 2 4-4"/><path d="M9 14h6M9 17h4"/>'],
  ['belanja', 'Belanja', '<path d="M3 4h2l2.4 11.2a2 2 0 002 1.6h7.7a2 2 0 002-1.5L21 8H6"/><circle cx="10" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/>'],
  ['kelola', 'Kelola', '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>'],
];
const ikon = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;

function render() {
  const app = $('#app');
  if (!S.session) return renderLogin(app);
  const tetapCek = tab === 'cek' && document.activeElement && document.activeElement.matches && document.activeElement.matches('.cek-input');
  if (tetapCek) return renderSyncBar(); // jangan ganggu saat sedang mengetik angka
  app.innerHTML = `
    <header class="top">
      <div>
        <div class="app-name">Stok Logistik</div>
        <div class="who">${esc(S.session.nama)}${DEMO ? ' · <b>Mode demo</b>' : ''}</div>
      </div>
      <button class="icon-btn" data-act="refresh" title="Muat ulang data">${ikon('<path d="M21 12a9 9 0 11-3-6.7L21 8"/><path d="M21 3v5h-5"/>')}</button>
    </header>
    <div id="syncbar"></div>
    <main class="page">${{ stok: pageStok, cek: pageCek, belanja: pageBelanja, kelola: pageKelola }[tab]()}</main>
    <nav class="bottom">${NAV.map(([k, l, p]) => `<button class="${tab === k ? 'on' : ''}" data-tab="${k}">${ikon(p)}<span>${l}</span></button>`).join('')}</nav>`;
  renderSyncBar();
}

function renderSyncBar() {
  const el = $('#syncbar');
  if (!el) return;
  let msg = '';
  if (syncError) msg = syncError;
  else if (S.outbox.length) msg = `Menyimpan ${S.outbox.length} perubahan…`;
  el.innerHTML = msg ? `<div class="syncbar ${syncError ? 'warn' : ''}">${esc(msg)}</div>` : '';
}

function pill(st) {
  return `<span class="pill ${STATUS[st].cls}">${STATUS[st].label}</span>`;
}

/* ---------- Halaman Stok ---------- */

function pageStok() {
  const all = semuaMetrik();
  const count = (s) => all.filter((m) => m.status === s).length;
  const biaya = all.reduce((s, m) => s + m.biaya, 0);
  const q = cari.toLowerCase();
  const list = all.filter((m) => (filter === 'semua' || m.status === filter) && (!q || m.item.nama.toLowerCase().includes(q) || (m.item.kategori || '').toLowerCase().includes(q)));
  const chip = (k, l, n) => `<button class="chip ${filter === k ? 'on' : ''}" data-filter="${k}">${l}${n !== undefined ? ` <b>${n}</b>` : ''}</button>`;
  const lastCek = S.data.cek.reduce((mx, c) => (c.tanggal > mx ? c.tanggal : mx), '');
  return `
    <section class="summary">
      <button class="sum sum-beli" data-filter="beli"><span>${count('beli')}</span>Perlu dibeli</button>
      <button class="sum sum-menipis" data-filter="menipis"><span>${count('menipis')}</span>Menipis</button>
      <button class="sum sum-biaya" data-tab="belanja"><span>${fmtRp(biaya)}</span>Perkiraan belanja</button>
    </section>
    <p class="muted small">Cek stok terakhir: ${lastCek ? fmtTgl(lastCek, true) : 'belum ada'}</p>
    <input class="search" type="search" placeholder="Cari barang atau kategori" value="${esc(cari)}" data-input="cari">
    <div class="chips">${chip('semua', 'Semua', all.length)}${chip('beli', 'Beli', count('beli'))}${chip('menipis', 'Menipis', count('menipis'))}${chip('aman', 'Aman', count('aman'))}${count('belum') ? chip('belum', 'Belum dicek', count('belum')) : ''}</div>
    <div class="list">
      ${list.length ? list.map(kartuBarang).join('') : `<div class="empty">${all.length ? 'Tidak ada barang yang cocok.' : 'Belum ada barang. Tambahkan di menu Kelola.'}</div>`}
    </div>`;
}

function kartuBarang(m) {
  const it = m.item;
  let info = 'Belum pernah dicek';
  if (m.stok !== null) {
    info = m.habis !== null ? `Habis ±${fmtNum(m.habis, 1)} minggu lagi` : m.pakai === 0 ? 'Tidak terpakai sejak cek sebelumnya' : 'Pemakaian dihitung setelah 2 kali cek';
  }
  return `
    <button class="card item" data-item="${esc(it.id)}">
      <div class="item-main">
        <div class="item-name">${esc(it.nama)}</div>
        <div class="item-sub">${esc(it.kategori || 'Tanpa kategori')} · ${info}</div>
      </div>
      <div class="item-side">
        ${pill(m.status)}
        <div class="item-stok">${m.stok === null ? '–' : fmtNum(m.stok, 1)} <small>${esc(it.satuan || '')}</small></div>
        ${m.saran ? `<div class="item-saran">beli ${fmtNum(m.saran)}</div>` : ''}
      </div>
    </button>`;
}

/* ---------- Halaman Cek Stok ---------- */

function pageCek() {
  if (!S.draftCek || !S.draftCek.tanggal) S.draftCek = { tanggal: today(), isi: {} };
  const isi = S.draftCek.isi || {};
  const terisi = Object.keys(isi).filter((k) => isi[k] !== '' && isi[k] !== null).length;
  const q = cariCek.toLowerCase();
  const items = S.data.barang.filter((b) => b.aktif !== 'TIDAK' && (!q || b.nama.toLowerCase().includes(q)));
  const groups = {};
  items.forEach((b) => (groups[b.kategori || 'Lainnya'] = groups[b.kategori || 'Lainnya'] || []).push(b));
  const order = Object.keys(groups).sort((a, b) => (KATEGORI.indexOf(a) + 1 || 99) - (KATEGORI.indexOf(b) + 1 || 99));
  return `
    <h1>Cek Stok</h1>
    <p class="muted">Hitung sisa barang di tempatnya, lalu isi angkanya. Barang yang dikosongkan tidak ikut disimpan.</p>
    <label class="field inline"><span>Tanggal cek</span><input type="date" value="${esc(S.draftCek.tanggal)}" data-input="tglcek" max="${today()}"></label>
    <input class="search" type="search" placeholder="Cari barang" value="${esc(cariCek)}" data-input="caricek">
    ${order
      .map(
        (g) => `<h2 class="group">${esc(g)}</h2><div class="list">${groups[g]
          .sort((a, b) => a.nama.localeCompare(b.nama))
          .map((b) => {
            const m = hitung(b);
            const v = isi[b.id] ?? '';
            return `<div class="card cek-row ${v !== '' ? 'filled' : ''}">
              <div class="item-main">
                <div class="item-name">${esc(b.nama)}</div>
                <div class="item-sub">${m.last ? `Terakhir ${fmtNum(m.last.sisa, 1)} (${fmtTgl(m.last.tanggal)})` : 'Belum pernah dicek'}${b.lokasi ? ' · ' + esc(b.lokasi) : ''}</div>
              </div>
              <div class="stepper">
                <button data-step="-1" data-id="${esc(b.id)}" aria-label="Kurangi">−</button>
                <input class="cek-input" type="number" inputmode="decimal" min="0" step="any" placeholder="${esc(b.satuan || '')}" value="${esc(v)}" data-cek="${esc(b.id)}">
                <button data-step="1" data-id="${esc(b.id)}" aria-label="Tambah">+</button>
              </div>
            </div>`;
          })
          .join('')}</div>`
      )
      .join('') || '<div class="empty">Belum ada barang. Tambahkan di menu Kelola.</div>'}
    <div class="sticky-action">
      <button class="btn primary block" data-act="simpanCek" ${terisi ? '' : 'disabled'}>${terisi ? `Simpan ${terisi} barang` : 'Isi sisa barang dulu'}</button>
    </div>`;
}

function simpanCek() {
  const isi = S.draftCek.isi || {};
  const tanggal = S.draftCek.tanggal || today();
  const now = new Date().toISOString();
  const checks = Object.keys(isi)
    .filter((k) => isi[k] !== '' && isi[k] !== null && !isNaN(Number(isi[k])))
    .map((barangId) => {
      const b = S.data.barang.find((x) => x.id === barangId) || {};
      return { id: uid(), tanggal, barangId, namaBarang: b.nama || '', sisa: Number(isi[barangId]), oleh: S.session.nama, dicatatPada: now };
    });
  if (!checks.length) return;
  S.draftCek = { tanggal: today(), isi: {} };
  kirim('addChecks', { checks }, (d) => d.cek.push(...checks));
  toast(`${checks.length} barang tercatat`);
  tab = 'stok';
  filter = 'semua';
  render();
}

/* ---------- Halaman Belanja ---------- */

function pageBelanja() {
  const all = semuaMetrik().filter((m) => m.status === 'beli' || m.status === 'menipis');
  const total = all.reduce((s, m) => s + m.biaya, 0);
  const recent = S.data.beli.slice().sort((a, b) => (b.tanggal + b.dicatatPada).localeCompare(a.tanggal + a.dicatatPada)).slice(0, 15);
  return `
    <h1>Belanja</h1>
    <div class="row-between">
      <h2 class="group">Daftar belanja</h2>
      ${all.length ? `<button class="btn small" data-act="salinDaftar">Salin / bagikan</button>` : ''}
    </div>
    <div class="list">
      ${all.length
        ? all
            .map(
              (m) => `<div class="card shop">
          <div class="item-main">
            <div class="item-name">${esc(m.item.nama)} ${pill(m.status)}</div>
            <div class="item-sub">Sisa ${fmtNum(m.stok, 1)} ${esc(m.item.satuan || '')}${m.item.tempatBeli ? ' · ' + esc(m.item.tempatBeli) : ''}</div>
          </div>
          <div class="item-side">
            <div class="item-stok">${fmtNum(m.saran)} <small>${esc(m.item.satuan || '')}</small></div>
            <div class="item-sub">${m.biaya ? fmtRp(m.biaya) : ''}</div>
            <button class="btn tiny" data-beli="${esc(m.item.id)}" data-qty="${m.saran}">Sudah dibeli</button>
          </div>
        </div>`
            )
            .join('')
        : '<div class="empty">Semua stok aman. Belum ada yang perlu dibeli.</div>'}
    </div>
    ${all.length ? `<div class="total">Perkiraan biaya <b>${fmtRp(total)}</b></div>` : ''}
    <button class="btn primary block" data-beli="">+ Catat belanja</button>
    <h2 class="group">Belanja terakhir</h2>
    <div class="list">
      ${recent.length
        ? recent
            .map(
              (b) => `<div class="card log">
          <div class="item-main">
            <div class="item-name">${esc(b.namaBarang)} · ${fmtNum(b.jumlah, 1)}</div>
            <div class="item-sub">${fmtTgl(b.tanggal, true)} · ${esc(b.oleh || '')}${b.hargaTotal ? ' · ' + fmtRp(b.hargaTotal) : ''}${b.catatan ? ' · ' + esc(b.catatan) : ''}</div>
          </div>
          <button class="icon-btn danger" data-hapusbeli="${esc(b.id)}" title="Hapus catatan">${ikon('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>')}</button>
        </div>`
            )
            .join('')
        : '<div class="empty">Belum ada catatan belanja.</div>'}
    </div>`;
}

function teksDaftar() {
  const all = semuaMetrik().filter((m) => m.status === 'beli' || m.status === 'menipis');
  const baris = (s) =>
    all
      .filter((m) => m.status === s)
      .map((m) => `- ${m.item.nama}: ${fmtNum(m.saran)} ${m.item.satuan || ''}`.trim())
      .join('\n');
  const total = all.reduce((s, m) => s + m.biaya, 0);
  let t = `*Daftar Belanja Logistik*\n${fmtTgl(today(), true)}\n`;
  if (all.some((m) => m.status === 'beli')) t += `\nPerlu dibeli:\n${baris('beli')}\n`;
  if (all.some((m) => m.status === 'menipis')) t += `\nMenipis:\n${baris('menipis')}\n`;
  t += `\nPerkiraan biaya: ${fmtRp(total)}`;
  return t;
}

async function salinDaftar() {
  const t = teksDaftar();
  if (navigator.share) {
    try {
      await navigator.share({ text: t });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(t);
    toast('Daftar belanja disalin');
  } catch (e) {
    modal('Daftar belanja', `<textarea class="copybox" readonly>${esc(t)}</textarea>`);
  }
}

function formBeli(barangId, qty) {
  const items = S.data.barang.filter((b) => b.aktif !== 'TIDAK').sort((a, b) => a.nama.localeCompare(b.nama));
  const b0 = items.find((b) => b.id === barangId);
  modal(
    'Catat belanja',
    `<form id="f-beli" class="form">
      <label class="field"><span>Tanggal</span><input type="date" name="tanggal" value="${today()}" max="${today()}" required></label>
      <label class="field"><span>Barang</span><select name="barangId" required>
        <option value="">Pilih barang</option>
        ${items.map((b) => `<option value="${esc(b.id)}" ${b.id === barangId ? 'selected' : ''}>${esc(b.nama)}</option>`).join('')}
      </select></label>
      <div class="two">
        <label class="field"><span>Jumlah <small id="beli-satuan">${esc(b0 ? b0.satuan : '')}</small></span><input type="number" name="jumlah" inputmode="decimal" min="0" step="any" value="${qty || ''}" required></label>
        <label class="field"><span>Harga total (Rp)</span><input type="number" name="hargaTotal" inputmode="numeric" min="0" step="any" value="${b0 && qty && b0.harga ? b0.harga * qty : ''}"></label>
      </div>
      <label class="field"><span>Tempat beli</span><input name="tempatBeli" value="${esc(b0 ? b0.tempatBeli : '')}"></label>
      <label class="field"><span>Catatan</span><input name="catatan" placeholder="Opsional"></label>
      <button class="btn primary block" type="submit">Simpan</button>
    </form>`
  );
  const f = $('#f-beli');
  const isiOtomatis = () => {
    const b = S.data.barang.find((x) => x.id === f.barangId.value);
    $('#beli-satuan').textContent = b ? b.satuan || '' : '';
    if (b && b.harga && f.jumlah.value) f.hargaTotal.value = b.harga * Number(f.jumlah.value);
    if (b && !f.tempatBeli.value) f.tempatBeli.value = b.tempatBeli || '';
  };
  f.barangId.addEventListener('change', isiOtomatis);
  f.jumlah.addEventListener('input', isiOtomatis);
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const b = S.data.barang.find((x) => x.id === f.barangId.value);
    if (!b) return;
    const purchase = {
      id: uid(),
      tanggal: f.tanggal.value || today(),
      barangId: b.id,
      namaBarang: b.nama,
      jumlah: Number(f.jumlah.value),
      hargaTotal: f.hargaTotal.value === '' ? null : Number(f.hargaTotal.value),
      oleh: S.session.nama,
      tempatBeli: f.tempatBeli.value.trim(),
      catatan: f.catatan.value.trim(),
      dicatatPada: new Date().toISOString(),
    };
    tutupModal();
    kirim('addPurchase', { purchase }, (d) => d.beli.push(purchase));
    toast('Belanja tercatat');
  });
}

/* ---------- Halaman Kelola ---------- */

function pageKelola() {
  const barang = S.data.barang.slice().sort((a, b) => (a.aktif === 'TIDAK') - (b.aktif === 'TIDAK') || a.nama.localeCompare(b.nama));
  const users = S.data.pengguna || [];
  const cek = S.data.cek.slice().sort((a, b) => (b.tanggal + b.dicatatPada).localeCompare(a.tanggal + a.dicatatPada)).slice(0, 20);
  return `
    <h1>Kelola</h1>
    <div class="row-between"><h2 class="group">Barang (${barang.filter((b) => b.aktif !== 'TIDAK').length})</h2><button class="btn small" data-editbarang="">+ Barang</button></div>
    <div class="list">${barang
      .map(
        (b) => `<button class="card item ${b.aktif === 'TIDAK' ? 'off' : ''}" data-editbarang="${esc(b.id)}">
        <div class="item-main"><div class="item-name">${esc(b.nama)}</div>
        <div class="item-sub">${esc(b.kategori || '')} · min ${fmtNum(b.stokMin, 1)} · ideal ${fmtNum(b.stokIdeal, 1)} ${esc(b.satuan || '')}${b.aktif === 'TIDAK' ? ' · tidak aktif' : ''}</div></div>
        <span class="chev">›</span></button>`
      )
      .join('') || '<div class="empty">Belum ada barang.</div>'}</div>

    <div class="row-between"><h2 class="group">Akun (${users.filter((u) => u.aktif !== 'TIDAK').length})</h2><button class="btn small" data-edituser="">+ Akun</button></div>
    <div class="list">${users
      .map(
        (u) => `<button class="card item ${u.aktif === 'TIDAK' ? 'off' : ''}" data-edituser="${esc(u.id)}">
        <div class="item-main"><div class="item-name">${esc(u.nama)}${u.id === S.session.id ? ' <small class="muted">(kamu)</small>' : ''}</div>
        <div class="item-sub">ID: ${esc(u.id)}${u.aktif === 'TIDAK' ? ' · tidak aktif' : ''}</div></div><span class="chev">›</span></button>`
      )
      .join('')}</div>

    <h2 class="group">Riwayat cek stok</h2>
    <div class="list">${cek
      .map(
        (c) => `<div class="card log"><div class="item-main"><div class="item-name">${esc(c.namaBarang)} · sisa ${fmtNum(c.sisa, 1)}</div>
        <div class="item-sub">${fmtTgl(c.tanggal, true)} · ${esc(c.oleh || '')}</div></div>
        <button class="icon-btn danger" data-hapuscek="${esc(c.id)}" title="Hapus catatan">${ikon('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>')}</button></div>`
      )
      .join('') || '<div class="empty">Belum ada cek stok.</div>'}</div>

    <h2 class="group">Sinkron</h2>
    <div class="card info">
      <div>${DEMO ? 'Mode demo: data hanya tersimpan di browser ini. Isi <code>sheetsUrl</code> di config.js untuk menyambung ke spreadsheet.' : 'Tersambung ke Google Sheets.'}</div>
      <div class="muted small">Terakhir dimuat: ${S.lastSync ? new Date(S.lastSync).toLocaleString('id-ID') : '–'}${S.outbox.length ? ` · ${S.outbox.length} perubahan menunggu` : ''}</div>
      ${DEMO ? '<button class="btn small" data-act="resetDemo">Kembalikan data demo</button>' : ''}
    </div>
    <button class="btn block" data-act="keluar">Keluar</button>
    <p class="muted small center">Stok Logistik Kantor v1</p>`;
}

function formBarang(id) {
  const b = S.data.barang.find((x) => x.id === id) || { aktif: 'YA' };
  const baru = !b.id;
  const kat = KATEGORI.includes(b.kategori) || !b.kategori ? KATEGORI : KATEGORI.concat(b.kategori);
  modal(
    baru ? 'Tambah barang' : 'Ubah barang',
    `<form id="f-barang" class="form">
      <label class="field"><span>Nama barang</span><input name="nama" value="${esc(b.nama || '')}" required maxlength="80"></label>
      <div class="two">
        <label class="field"><span>Kategori</span><select name="kategori">${kat.map((k) => `<option ${k === (b.kategori || 'Lainnya') ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></label>
        <label class="field"><span>Satuan</span><input name="satuan" value="${esc(b.satuan || '')}" placeholder="botol, pak, rim" required></label>
      </div>
      <div class="two">
        <label class="field"><span>Stok minimum</span><input type="number" name="stokMin" min="0" step="any" inputmode="decimal" value="${b.stokMin ?? ''}" required></label>
        <label class="field"><span>Stok ideal</span><input type="number" name="stokIdeal" min="0" step="any" inputmode="decimal" value="${b.stokIdeal ?? ''}" required></label>
      </div>
      <p class="hint">Stok minimum: batas mulai menipis. Stok ideal: jumlah yang dituju setelah belanja.</p>
      <label class="field"><span>Harga satuan (Rp)</span><input type="number" name="harga" min="0" step="any" inputmode="numeric" value="${b.harga ?? ''}"></label>
      <div class="two">
        <label class="field"><span>Lokasi simpan</span><input name="lokasi" value="${esc(b.lokasi || '')}"></label>
        <label class="field"><span>Tempat beli</span><input name="tempatBeli" value="${esc(b.tempatBeli || '')}"></label>
      </div>
      ${baru ? '' : `<label class="check"><input type="checkbox" name="aktif" ${b.aktif !== 'TIDAK' ? 'checked' : ''}> Masih dipakai (hilangkan centang untuk menyembunyikan barang ini)</label>`}
      <button class="btn primary block" type="submit">Simpan</button>
    </form>`
  );
  $('#f-barang').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    const nama = f.nama.value.trim();
    if (S.data.barang.some((x) => x.id !== b.id && x.nama.toLowerCase() === nama.toLowerCase())) return toast('Nama barang sudah ada');
    const n = (v) => (v === '' ? null : Number(v));
    const item = {
      id: b.id || uid(),
      nama,
      kategori: f.kategori.value,
      satuan: f.satuan.value.trim(),
      stokMin: n(f.stokMin.value),
      stokIdeal: n(f.stokIdeal.value),
      harga: n(f.harga.value),
      lokasi: f.lokasi.value.trim(),
      tempatBeli: f.tempatBeli.value.trim(),
      aktif: baru || f.aktif.checked ? 'YA' : 'TIDAK',
      diubahOleh: S.session.nama,
      diubahPada: new Date().toISOString(),
    };
    tutupModal();
    kirim('saveItem', { item }, (d) => {
      const i = d.barang.findIndex((x) => x.id === item.id);
      if (i >= 0) d.barang[i] = item;
      else d.barang.push(item);
    });
    toast(baru ? 'Barang ditambahkan' : 'Barang disimpan');
  });
}

function formUser(id) {
  const u = (S.data.pengguna || []).find((x) => x.id === id);
  const baru = !u;
  const diri = u && u.id === S.session.id;
  modal(
    baru ? 'Tambah akun' : diri ? 'Akun saya' : 'Ubah akun',
    `<form id="f-user" class="form">
      <label class="field"><span>Nama</span><input name="nama" value="${esc(u ? u.nama : '')}" required maxlength="60"></label>
      <label class="field"><span>ID login</span><input name="userid" value="${esc(u ? u.id : '')}" ${baru ? '' : 'readonly'} required pattern="[a-zA-Z0-9._-]{3,40}" autocapitalize="off" autocomplete="off" title="Minimal 3 huruf/angka, tanpa spasi"></label>
      <label class="field"><span>${baru ? 'Password' : 'Password baru'}</span><input name="pw" type="password" minlength="6" ${baru ? 'required' : 'placeholder="Kosongkan kalau tidak diganti"'} autocomplete="new-password"></label>
      ${baru || diri ? '' : `<label class="check"><input type="checkbox" name="aktif" ${u.aktif !== 'TIDAK' ? 'checked' : ''}> Akun aktif (hilangkan centang supaya tidak bisa masuk lagi)</label>`}
      <p class="hint">${baru ? 'Berikan ID dan password ini ke petugas. Mereka bisa menggantinya sendiri lewat Kelola → nama mereka.' : 'Password minimal 6 karakter.'}</p>
      <button class="btn primary block" type="submit">Simpan</button>
    </form>`
  );
  $('#f-user').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const tid = f.userid.value.trim().toLowerCase();
    if (baru && (S.data.pengguna || []).some((x) => x.id === tid)) return toast('ID sudah dipakai');
    const target = { id: tid, nama: f.nama.value.trim(), aktif: !baru && !diri && !f.aktif.checked ? 'TIDAK' : 'YA' };
    if (f.pw.value) target.hash = await hashPassword(tid, f.pw.value);
    tutupModal();
    kirim('saveUser', { target }, (d) => {
      const i = d.pengguna.findIndex((x) => x.id === tid);
      const pub = { id: tid, nama: target.nama, aktif: target.aktif };
      if (i >= 0) Object.assign(d.pengguna[i], pub);
      else d.pengguna.push(pub);
    });
    if (diri) S.session.nama = target.nama;
    toast('Akun disimpan');
  });
}

/* ---------- Detail barang ---------- */

function detailBarang(id) {
  const b = S.data.barang.find((x) => x.id === id);
  if (!b) return;
  const m = hitung(b);
  const riwayat = m.cek
    .map((c) => ({ t: c.tanggal, k: c.dicatatPada, txt: `Dicek: sisa ${fmtNum(c.sisa, 1)}`, oleh: c.oleh }))
    .concat(m.beli.map((p) => ({ t: p.tanggal, k: p.dicatatPada, txt: `Dibeli: +${fmtNum(p.jumlah, 1)}${p.hargaTotal ? ' (' + fmtRp(p.hargaTotal) + ')' : ''}`, oleh: p.oleh, beli: true })))
    .sort((a, b2) => (b2.t + b2.k).localeCompare(a.t + a.k))
    .slice(0, 12);
  modal(
    b.nama,
    `<div class="detail">
      <div class="detail-head">${pill(m.status)} <span class="muted">${esc(b.kategori || '')}</span></div>
      <div class="stats">
        <div><span>${m.stok === null ? '–' : fmtNum(m.stok, 1)}</span>Stok sekarang (${esc(b.satuan || '')})</div>
        <div><span>${m.pakai === null ? '–' : fmtNum(m.pakai, 1)}</span>Pemakaian / minggu</div>
        <div><span>${m.habis === null ? '–' : '±' + fmtNum(m.habis, 1)}</span>Minggu sampai habis</div>
        <div><span>${m.saran ? fmtNum(m.saran) : '–'}</span>Saran beli</div>
      </div>
      <p class="muted small">Minimum ${fmtNum(b.stokMin, 1)} · ideal ${fmtNum(b.stokIdeal, 1)} · ${b.harga ? fmtRp(b.harga) + ' / ' + esc(b.satuan || 'satuan') : 'harga belum diisi'}${b.lokasi ? ' · disimpan di ' + esc(b.lokasi) : ''}</p>
      <h3>Riwayat</h3>
      <ul class="timeline">${riwayat.map((r) => `<li class="${r.beli ? 'in' : ''}"><b>${fmtTgl(r.t, true)}</b> ${esc(r.txt)} <span class="muted">· ${esc(r.oleh || '')}</span></li>`).join('') || '<li class="muted">Belum ada riwayat.</li>'}</ul>
      <div class="two">
        <button class="btn" data-editbarang="${esc(b.id)}">Ubah barang</button>
        <button class="btn primary" data-beli="${esc(b.id)}" data-qty="${m.saran || ''}">Catat belanja</button>
      </div>
    </div>`
  );
}

/* ---------- Modal ---------- */

function modal(judul, isi) {
  $('#modal-root').innerHTML = `<div class="overlay" data-act="tutup"><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(judul)}">
    <div class="sheet-head"><h2>${esc(judul)}</h2><button class="icon-btn" data-act="tutup" aria-label="Tutup">✕</button></div>
    <div class="sheet-body">${isi}</div></div></div>`;
  const first = $('#modal-root input:not([readonly]), #modal-root select');
  if (first && window.innerWidth > 700) first.focus();
}
function tutupModal() {
  $('#modal-root').innerHTML = '';
}

/* ---------- Login ---------- */

let modeSetup = false;

function renderLogin(app) {
  app.innerHTML = `
    <div class="login">
      <div class="login-card">
        <img src="./icons/icon-192.png" alt="" class="login-logo">
        <h1>Stok Logistik Kantor</h1>
        ${modeSetup
          ? `<p class="muted">Spreadsheet masih kosong. Buat akun pertama untuk mulai.</p>
          <form id="f-setup" class="form">
            <label class="field"><span>Nama</span><input name="nama" required></label>
            <label class="field"><span>ID login</span><input name="userid" required pattern="[a-zA-Z0-9._-]{3,40}" autocapitalize="off" title="Minimal 3 huruf/angka, tanpa spasi"></label>
            <label class="field"><span>Password</span><input name="pw" type="password" minlength="6" required autocomplete="new-password"></label>
            <button class="btn primary block" type="submit">Buat akun & masuk</button>
          </form>`
          : `<form id="f-login" class="form">
            <label class="field"><span>ID</span><input name="userid" required autocapitalize="off" autocomplete="username"></label>
            <label class="field"><span>Password</span><input name="pw" type="password" required autocomplete="current-password"></label>
            <button class="btn primary block" type="submit">Masuk</button>
          </form>
          ${DEMO ? '<p class="demo-note">Mode demo · ID <b>demo</b> · password <b>demo123</b></p>' : ''}`}
        <p class="login-err" id="login-err"></p>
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
      btn.textContent = 'Memeriksa…';
      try {
        const hash = await hashPassword(id, fl.pw.value);
        const res = await api('login', { auth: { id, hash } });
        if (!res.ok) throw new Error(res.error === 'AUTH' ? 'ID atau password salah.' : res.error);
        masuk(res, hash);
      } catch (ex) {
        err(ex.message === 'Failed to fetch' ? 'Tidak bisa tersambung. Periksa internet.' : ex.message);
        btn.disabled = false;
        btn.textContent = 'Masuk';
      }
    });
  const fs = $('#f-setup');
  if (fs)
    fs.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = fs.userid.value.trim().toLowerCase();
      try {
        const hash = await hashPassword(id, fs.pw.value);
        const res = await api('setup', { user: { id, nama: fs.nama.value.trim(), hash } });
        if (!res.ok) throw new Error(res.error);
        modeSetup = false;
        masuk(res, hash);
      } catch (ex) {
        err(ex.message);
      }
    });
}

function masuk(res, hash) {
  S.session = { id: res.user.id, nama: res.user.nama, hash };
  S.data = res.data;
  S.lastSync = new Date().toISOString();
  S.outbox = [];
  tab = 'stok';
  save();
  render();
}

function keluar(pesan) {
  S.session = null;
  S.outbox = [];
  S.data = { barang: [], cek: [], beli: [], pengguna: [] };
  save();
  tutupModal();
  render();
  if (pesan) toast(pesan);
  cekSetup();
}

async function cekSetup() {
  if (DEMO) {
    const db = demoDb();
    if (!db.pengguna.length) {
      db.pengguna.push({ id: 'demo', nama: 'Petugas Demo', hash: await hashPassword('demo', 'demo123'), aktif: 'YA', dibuatPada: '' });
      localStorage.setItem('stok-demo-db', JSON.stringify(db));
    }
    return;
  }
  try {
    const res = await api('status');
    if (res.ok && !res.hasUsers && !S.session) {
      modeSetup = true;
      render();
    }
  } catch (e) {}
}

/* ------------------------------------------------------------------ */
/* Event                                                              */
/* ------------------------------------------------------------------ */

document.addEventListener('click', (e) => {
  const t = e.target.closest('button, [data-act], .overlay');
  if (!t) return;
  const d = t.dataset;
  if (d.act === 'tutup' && (e.target === t || t.tagName === 'BUTTON')) return tutupModal();
  if (d.tab) {
    tab = d.tab;
    tutupModal();
    render();
    window.scrollTo(0, 0);
    return;
  }
  if (d.filter !== undefined) {
    filter = d.filter;
    tab = 'stok';
    return render();
  }
  if (d.item) return detailBarang(d.item);
  if (d.beli !== undefined) return formBeli(d.beli, Number(d.qty) || '');
  if (d.editbarang !== undefined) return formBarang(d.editbarang);
  if (d.edituser !== undefined) return formUser(d.edituser);
  if (d.step) {
    const inp = $(`[data-cek="${CSS.escape(d.id)}"]`);
    const cur = inp.value === '' ? (hitung(S.data.barang.find((b) => b.id === d.id)).last?.sisa ?? 0) - (Number(d.step) > 0 ? 1 : -1) : Number(inp.value);
    inp.value = Math.max(0, cur + Number(d.step));
    setDraft(d.id, inp.value);
    return;
  }
  if (d.hapusbeli) {
    const b = S.data.beli.find((x) => x.id === d.hapusbeli);
    if (b && confirm(`Hapus catatan belanja ${b.namaBarang} (${b.jumlah}) tanggal ${fmtTgl(b.tanggal, true)}?`))
      kirim('deletePurchase', { id: b.id }, (dt) => (dt.beli = dt.beli.filter((x) => x.id !== b.id)));
    return;
  }
  if (d.hapuscek) {
    const c = S.data.cek.find((x) => x.id === d.hapuscek);
    if (c && confirm(`Hapus catatan cek ${c.namaBarang} (sisa ${c.sisa}) tanggal ${fmtTgl(c.tanggal, true)}?`))
      kirim('deleteCheck', { id: c.id }, (dt) => (dt.cek = dt.cek.filter((x) => x.id !== c.id)));
    return;
  }
  switch (d.act) {
    case 'refresh':
      return muatUlang(false);
    case 'simpanCek':
      return simpanCek();
    case 'salinDaftar':
      return salinDaftar();
    case 'keluar':
      if (!S.outbox.length || confirm('Masih ada perubahan yang belum terkirim. Tetap keluar?')) keluar();
      return;
    case 'resetDemo':
      if (confirm('Kembalikan semua data demo ke awal?')) {
        localStorage.removeItem('stok-demo-db');
        keluar('Data demo dikembalikan');
      }
      return;
  }
});

function setDraft(id, v) {
  S.draftCek.isi = S.draftCek.isi || {};
  if (v === '') delete S.draftCek.isi[id];
  else S.draftCek.isi[id] = v;
  save();
  const row = $(`[data-cek="${CSS.escape(id)}"]`)?.closest('.cek-row');
  if (row) row.classList.toggle('filled', v !== '');
  const n = Object.keys(S.draftCek.isi).length;
  const btn = $('[data-act="simpanCek"]');
  if (btn) {
    btn.disabled = !n;
    btn.textContent = n ? `Simpan ${n} barang` : 'Isi sisa barang dulu';
  }
}

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.cek) return setDraft(t.dataset.cek, t.value);
  const k = t.dataset.input;
  if (k === 'cari' || k === 'caricek') {
    if (k === 'cari') cari = t.value;
    else cariCek = t.value;
    const pos = t.selectionStart;
    render();
    const n = $(`[data-input="${k}"]`);
    n.focus();
    try {
      n.setSelectionRange(pos, pos);
    } catch (ex) {}
  }
  if (k === 'tglcek') {
    S.draftCek.tanggal = t.value || today();
    save();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') tutupModal();
});

window.addEventListener('online', () => flush());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') muatUlang(true);
});
setInterval(() => {
  if (document.visibilityState === 'visible') (S.outbox.length ? flush() : muatUlang(true));
}, 120000);

/* ------------------------------------------------------------------ */
/* Mulai                                                              */
/* ------------------------------------------------------------------ */

load();
render();
if (S.session) muatUlang(true);
else cekSetup();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js').catch(() => {});
