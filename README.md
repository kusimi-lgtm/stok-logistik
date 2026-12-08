# Stok Logistik Kantor

Aplikasi web (PWA) untuk mencatat stok logistik kantor: cek stok mingguan, catatan belanja, dan daftar belanja otomatis. Data disimpan di Google Sheets. Di HP, aplikasinya bisa dipasang seperti aplikasi biasa.

## Isi aplikasi

- **Stok**: semua barang beserta statusnya (Beli, Menipis, Aman, Belum dicek), stok sekarang, perkiraan habis, dan saran beli.
- **Cek Stok**: isi sisa semua barang dalam satu layar, lalu simpan sekali. Isian yang belum disimpan tetap tersimpan walaupun aplikasi ditutup.
- **Belanja**: daftar belanja beserta perkiraan biaya, tombol untuk menyalin atau membagikan daftar ke WhatsApp, dan formulir catat belanja.
- **Kelola**: tambah atau ubah barang, kelola akun petugas, riwayat cek (bisa dihapus kalau salah input), dan tombol keluar.

Semua akun punya hak yang sama.

## Cara menghitung

- **Stok sekarang** = sisa saat cek terakhir + belanja yang dicatat sesudah cek itu.
- **Pemakaian per minggu** = rata-rata dari paling banyak 4 jarak cek terakhir. Angkanya baru muncul setelah barang dicek 2 kali.
- **Beli**: stok habis, atau diperkirakan habis kurang dari 1 minggu lagi.
- **Menipis**: stok sudah di batas minimum, atau diperkirakan habis kurang dari 2 minggu lagi.
- **Saran beli**: jumlah yang perlu dibeli supaya stok mencapai stok ideal. Kalau stok ideal masih kurang untuk 2 minggu pemakaian, saran beli dihitung untuk kebutuhan 2 minggu.

## Mencoba dulu (mode demo)

Kalau `sheetsUrl` di `config.js` masih kosong, aplikasi berjalan dalam mode demo dengan data contoh. Masuk dengan ID `demo` dan password `demo123`. Data demo hanya tersimpan di browser yang dipakai.

## Menyambungkan ke Google Sheets

1. Buat 1 Google Spreadsheet baru, misalnya `Stok Logistik Data`.
2. Buka **Extensions → Apps Script**. Hapus isi editor, tempel seluruh isi `google-apps-script/Code.gs`, lalu klik **Save**.
3. Klik **Deploy → New deployment**, pilih tipe **Web app**. Isi *Execute as*: **Me** dan *Who has access*: **Anyone**, lalu klik **Deploy** dan berikan izin Google.
4. Salin **Web App URL** (`https://script.google.com/macros/s/.../exec`), lalu tempel ke `config.js` di bagian `sheetsUrl`.
5. Buka aplikasinya. Karena spreadsheet masih kosong, aplikasi akan meminta kamu membuat **akun pertama**.
6. Tambahkan barang di **Kelola → + Barang**, lalu buatkan akun untuk petugas piket di **Kelola → + Akun**.

Tab `Barang`, `Cek Stok`, `Pembelian`, dan `Pengguna` dibuat otomatis di spreadsheet. Isinya boleh dibaca kapan saja, tetapi ubah datanya lewat aplikasi supaya ID dan formatnya tetap rapi.

**Kalau `Code.gs` diperbarui:** buka Apps Script → **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**. URL-nya tetap sama.

## Online-kan di GitHub Pages

1. Buat repo baru, misalnya `stok-logistik`, lalu unggah semua file di folder ini (folder `google-apps-script` boleh ikut diunggah).
2. Buka **Settings → Pages**. Pilih *Deploy from a branch*, branch `main`, folder `/ (root)`.
3. Alamatnya akan menjadi `https://<username>.github.io/stok-logistik/`.

Cara memasang di HP:
- **Android (Chrome)**: buka alamatnya, ketuk menu ⋮, lalu pilih **Instal aplikasi** atau **Tambahkan ke layar utama**.
- **iPhone (Safari)**: ketuk tombol Bagikan, lalu pilih **Tambahkan ke Layar Utama**.

## Keamanan

- Password tidak pernah dikirim atau disimpan. Yang disimpan hanya hash SHA-256 dari ID dan password, dan hash itu dicek di setiap permintaan ke server.
- Siapa pun yang bisa membuka spreadsheet bisa melihat isi tab `Pengguna`, jadi spreadsheetnya jangan dibagikan ke orang lain.
- Akun petugas yang sudah tidak bertugas bisa dinonaktifkan lewat **Kelola → nama akun**.

## Kalau sedang offline

Catatan baru tetap bisa disimpan dan langsung terlihat di aplikasi. Begitu internet tersambung lagi, catatan itu otomatis dikirim ke spreadsheet. Bar kuning di bagian atas layar menandakan masih ada catatan yang menunggu dikirim.
