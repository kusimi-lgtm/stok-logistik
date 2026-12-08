/**
 * Stok Logistik Kantor — Google Apps Script Backend (v1)
 *
 * Cara pasang:
 * 1. Buat 1 Google Spreadsheet baru (misal: "Stok Logistik Data").
 * 2. Extensions → Apps Script. Hapus isi editor, tempel SELURUH file ini, klik Save.
 * 3. Deploy → New deployment → Web app
 *      Execute as: Me
 *      Who has access: Anyone
 * 4. Copy URL Web App (…/exec) lalu isi ke config.js (sheetsUrl).
 *
 * Kalau file ini diperbarui: Deploy → Manage deployments → ✏️ Edit →
 * Version: New version → Deploy (URL tetap sama).
 *
 * Tab spreadsheet dibuat otomatis: Barang, Cek Stok, Pembelian, Pengguna.
 * Data boleh dibaca langsung di spreadsheet. Ubah data lewat aplikasi supaya
 * ID dan format tanggal tetap rapi.
 *
 * Keamanan: setiap permintaan dicek ID + hash password. Password asli tidak
 * pernah dikirim atau disimpan.
 */

const TABS = {
  barang: {
    name: 'Barang',
    headers: ['ID', 'Nama', 'Kategori', 'Satuan', 'Stok Minimum', 'Stok Ideal', 'Harga Satuan', 'Lokasi', 'Tempat Beli', 'Aktif', 'Diubah Oleh', 'Diubah Pada'],
    keys: ['id', 'nama', 'kategori', 'satuan', 'stokMin', 'stokIdeal', 'harga', 'lokasi', 'tempatBeli', 'aktif', 'diubahOleh', 'diubahPada'],
  },
  cek: {
    name: 'Cek Stok',
    headers: ['ID', 'Tanggal', 'ID Barang', 'Nama Barang', 'Sisa', 'Dicek Oleh', 'Dicatat Pada'],
    keys: ['id', 'tanggal', 'barangId', 'namaBarang', 'sisa', 'oleh', 'dicatatPada'],
  },
  beli: {
    name: 'Pembelian',
    headers: ['ID', 'Tanggal', 'ID Barang', 'Nama Barang', 'Jumlah', 'Harga Total', 'Dibeli Oleh', 'Tempat Beli', 'Catatan', 'Dicatat Pada'],
    keys: ['id', 'tanggal', 'barangId', 'namaBarang', 'jumlah', 'hargaTotal', 'oleh', 'tempatBeli', 'catatan', 'dicatatPada'],
  },
  pengguna: {
    name: 'Pengguna',
    headers: ['ID', 'Nama', 'Password Hash', 'Aktif', 'Dibuat Pada'],
    keys: ['id', 'nama', 'hash', 'aktif', 'dibuatPada'],
  },
};

const NUMBER_KEYS = ['stokMin', 'stokIdeal', 'harga', 'sisa', 'jumlah', 'hargaTotal'];

/* ------------------------------------------------------------------------ */
/* Tabel                                                                    */
/* ------------------------------------------------------------------------ */

function tab(key) {
  const def = TABS[key];
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(def.name);
  if (!sh) {
    sh = ss.insertSheet(def.name);
    sh.getRange(1, 1, 1, def.headers.length).setValues([def.headers]).setFontWeight('bold').setBackground('#f3f3f3');
    sh.setFrozenRows(1);
    // Kolom teks dipaksa teks supaya tanggal & ID tidak diubah Google Sheets
    sh.getRange('A:D').setNumberFormat('@');
  }
  return sh;
}

function fmtDate(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return String(v || '');
}

function readTable(key) {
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
      if (k === 'tanggal') v = fmtDate(v);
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
  const sh = tab(key);
  const data = objs.map((o) => toRow(key, o));
  sh.getRange(sh.getLastRow() + 1, 1, data.length, data[0].length).setValues(data);
}

function updateRow(key, row, obj) {
  const sh = tab(key);
  const data = [toRow(key, obj)];
  sh.getRange(row, 1, 1, data[0].length).setValues(data);
}

function deleteById(key, id) {
  const found = readTable(key).find((r) => r.id === id);
  if (found) tab(key).deleteRow(found._row);
  return !!found;
}

function clean(o) {
  const c = {};
  Object.keys(o).forEach((k) => {
    if (k !== '_row' && k !== 'hash') c[k] = o[k];
  });
  return c;
}

/* ------------------------------------------------------------------------ */
/* Akun                                                                     */
/* ------------------------------------------------------------------------ */

function authenticate(auth) {
  if (!auth || !auth.id || !auth.hash) return null;
  const u = readTable('pengguna').find(
    (x) => x.id.toLowerCase() === String(auth.id).toLowerCase() && x.hash === auth.hash && x.aktif !== 'TIDAK'
  );
  return u ? { id: u.id, nama: u.nama } : null;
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
/* Aksi                                                                     */
/* ------------------------------------------------------------------------ */

function loadAll() {
  return {
    barang: readTable('barang').map(clean),
    cek: readTable('cek').map(clean),
    beli: readTable('beli').map(clean),
    pengguna: readTable('pengguna').map(clean),
  };
}

function handle(p) {
  const action = p.action;
  const now = new Date().toISOString();

  if (action === 'status') {
    return { ok: true, hasUsers: readTable('pengguna').length > 0 };
  }

  if (action === 'setup') {
    // Hanya bisa dipakai sekali: membuat akun pertama saat tab Pengguna masih kosong
    if (readTable('pengguna').length > 0) return { ok: false, error: 'SUDAH_ADA_AKUN' };
    const id = str(p.user && p.user.id, 40).toLowerCase();
    const nama = str(p.user && p.user.nama, 60);
    const hash = str(p.user && p.user.hash, 100);
    if (!id || !nama || hash.length < 32) return { ok: false, error: 'DATA_KURANG' };
    appendRows('pengguna', [{ id: id, nama: nama, hash: hash, aktif: 'YA', dibuatPada: now }]);
    return { ok: true, user: { id: id, nama: nama }, data: loadAll() };
  }

  const user = authenticate(p.auth);
  if (!user) return { ok: false, error: 'AUTH' };

  if (action === 'login' || action === 'load') {
    return { ok: true, user: user, data: loadAll() };
  }

  if (action === 'saveItem') {
    const it = p.item || {};
    const id = str(it.id, 40);
    const nama = str(it.nama, 80);
    if (!id || !nama) return { ok: false, error: 'DATA_KURANG' };
    const obj = {
      id: id,
      nama: nama,
      kategori: str(it.kategori, 40),
      satuan: str(it.satuan, 30),
      stokMin: num(it.stokMin),
      stokIdeal: num(it.stokIdeal),
      harga: num(it.harga),
      lokasi: str(it.lokasi, 60),
      tempatBeli: str(it.tempatBeli, 60),
      aktif: it.aktif === 'TIDAK' ? 'TIDAK' : 'YA',
      diubahOleh: user.nama,
      diubahPada: now,
    };
    const found = readTable('barang').find((r) => r.id === id);
    if (found) updateRow('barang', found._row, obj);
    else appendRows('barang', [obj]);
    return { ok: true };
  }

  if (action === 'addChecks') {
    const existing = {};
    readTable('cek').forEach((r) => (existing[r.id] = true));
    const rows = (p.checks || [])
      .filter((c) => c && c.id && !existing[c.id] && num(c.sisa) !== null)
      .map((c) => ({
        id: str(c.id, 40),
        tanggal: str(c.tanggal, 10),
        barangId: str(c.barangId, 40),
        namaBarang: str(c.namaBarang, 80),
        sisa: num(c.sisa),
        oleh: user.nama,
        dicatatPada: str(c.dicatatPada, 30) || now,
      }));
    appendRows('cek', rows);
    return { ok: true, added: rows.length };
  }

  if (action === 'addPurchase') {
    const b = p.purchase || {};
    if (!b.id || num(b.jumlah) === null) return { ok: false, error: 'DATA_KURANG' };
    if (readTable('beli').some((r) => r.id === b.id)) return { ok: true, added: 0 }; // sudah tersimpan
    appendRows('beli', [{
      id: str(b.id, 40),
      tanggal: str(b.tanggal, 10),
      barangId: str(b.barangId, 40),
      namaBarang: str(b.namaBarang, 80),
      jumlah: num(b.jumlah),
      hargaTotal: num(b.hargaTotal),
      oleh: user.nama,
      tempatBeli: str(b.tempatBeli, 60),
      catatan: str(b.catatan, 300),
      dicatatPada: str(b.dicatatPada, 30) || now,
    }]);
    return { ok: true, added: 1 };
  }

  if (action === 'deleteCheck') return { ok: true, deleted: deleteById('cek', str(p.id, 40)) };
  if (action === 'deletePurchase') return { ok: true, deleted: deleteById('beli', str(p.id, 40)) };

  if (action === 'saveUser') {
    const u = p.target || {};
    const id = str(u.id, 40).toLowerCase();
    if (!id) return { ok: false, error: 'DATA_KURANG' };
    const users = readTable('pengguna');
    const found = users.find((r) => r.id.toLowerCase() === id);
    if (found) {
      const aktif = u.aktif === 'TIDAK' ? 'TIDAK' : 'YA';
      if (aktif === 'TIDAK' && id === user.id.toLowerCase()) return { ok: false, error: 'TIDAK_BISA_NONAKTIFKAN_DIRI' };
      updateRow('pengguna', found._row, {
        id: found.id,
        nama: str(u.nama, 60) || found.nama,
        hash: u.hash ? str(u.hash, 100) : found.hash,
        aktif: aktif,
        dibuatPada: found.dibuatPada,
      });
    } else {
      if (!u.hash || !str(u.nama, 60)) return { ok: false, error: 'DATA_KURANG' };
      appendRows('pengguna', [{ id: id, nama: str(u.nama, 60), hash: str(u.hash, 100), aktif: 'YA', dibuatPada: now }]);
    }
    return { ok: true };
  }

  return { ok: false, error: 'AKSI_TIDAK_DIKENAL' };
}

/* ------------------------------------------------------------------------ */
/* Endpoint                                                                 */
/* ------------------------------------------------------------------------ */

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
    return reply(handle(JSON.parse(e.postData.contents)));
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  } finally {
    try {
      lock.releaseLock();
    } catch (err) {}
  }
}

function doGet() {
  return reply({ ok: true, app: 'Stok Logistik Kantor', version: 1 });
}
