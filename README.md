# Office Stock (Stok Logistik Kantor)

Aplikasi web (PWA) untuk mencatat stok logistik kantor: cek stok mingguan, catatan belanja, dan daftar belanja otomatis. Data disimpan di Google Sheets. Di HP, aplikasinya bisa dipasang seperti aplikasi biasa.

## Isi aplikasi

Tampilan aplikasi berbahasa Inggris, dengan tema biru lembut dan pilihan Light / Dark / Auto.

- **Overview**: ringkasan Buy now, Running low, In stock, dan perkiraan biaya belanja. Di laptop, tabel stok, daftar belanja, dan aktivitas terbaru tampil sekaligus. Di HP, barang dikelompokkan berdasarkan apa yang perlu dilakukan.
- **Check stock**: isi sisa semua barang dalam satu layar, lalu simpan sekali. Setelah disimpan, ada tombol untuk langsung masuk ke mode belanja.
- **Shopping**: daftar belanja, tombol bagikan ke WhatsApp, dan **mode belanja**: centang barang yang sudah dibeli, ubah jumlahnya, lalu catat semuanya sekaligus. Tombol **Stock** di mode belanja menampilkan kondisi stok tanpa keluar dari mode belanja.
- **Struk belanja (Receipts)**: setiap kali mode belanja selesai, struk otomatis muncul berisi daftar barang, jumlah, harga, dan total belanja hari itu. Struk bisa dicetak atau disimpan sebagai PDF (tombol **Print / PDF**) atau disalin sebagai teks untuk WhatsApp. Semua struk tersimpan di halaman **Shopping → Receipts**. Kata-kata di struk (judul, nama organisasi, alamat, catatan, penanda tangan) bisa diubah lewat **Edit template**, termasuk opsi menampilkan rekening bank (defaultnya tidak tampil). Template disimpan di tab `Settings` spreadsheet, jadi sama untuk semua orang.
- **Items**: tambah atau ubah barang. Tombol **Reference list** berisi daftar acuan (`reference.js`) yang bisa dipilih, tapi tidak otomatis ditambahkan.
- **Settings**: tema, akun tim, riwayat cek stok, sinkron, dan keluar. Di HP dibuka lewat lingkaran inisial nama di pojok kanan atas.
- Di HP ada tombol **+** bulat di tengah navigasi bawah untuk cek stok, catat belanja, tambah barang, dan mulai belanja.

Aplikasi mendukung beberapa kantor (default: Atelier Creative House dan Constella Creative Space). **Admin** bisa mengakses semua kantor (pindah lewat tombol nama kantor di header), mengelola akun dan peran, daftar kantor, serta template struk per kantor. **Member** hanya bisa mengakses kantor yang diberikan admin, dan di kantor itu bisa cek stok, belanja, tambah/ubah barang, serta menghapus catatan yang salah. Akun pertama otomatis menjadi admin. Daftar acuan bisa diubah di file `reference.js`.

## Cara menghitung

- **Stok sekarang** = sisa saat cek terakhir + belanja yang dicatat sesudah cek itu.
- **Pemakaian per minggu** = rata-rata dari paling banyak 4 jarak cek terakhir. Angkanya baru muncul setelah barang dicek 2 kali.
- **Beli**: stok habis, atau diperkirakan habis kurang dari 1 minggu lagi.
- **Menipis**: stok sudah di batas minimum, atau diperkirakan habis kurang dari 2 minggu lagi.
- **Saran beli**: jumlah yang perlu dibeli supaya stok mencapai stok ideal. Kalau stok ideal masih kurang untuk 2 minggu pemakaian, saran beli dihitung untuk kebutuhan 2 minggu.

## Mencoba dulu (mode demo)

Kalau `sheetsUrl` di `config.js` masih kosong, aplikasi berjalan dalam mode demo dengan data contoh. Masuk dengan ID `demo` dan password `demo123`. Data demo hanya tersimpan di browser yang dipakai.

## Menyambungkan ke Google Sheets

1. Buat 1 Google Spreadsheet baru, misalnya `Office Stock Data`.
2. Buka **Extensions → Apps Script**. Hapus isi editor, tempel seluruh isi `google-apps-script/Code.gs`, lalu klik **Save**.
3. Klik **Deploy → New deployment**, pilih tipe **Web app**. Isi *Execute as*: **Me** dan *Who has access*: **Anyone**, lalu klik **Deploy** dan berikan izin Google.
4. Salin **Web App URL** (`https://script.google.com/macros/s/.../exec`), lalu tempel ke `config.js` di bagian `sheetsUrl`.
5. Buka aplikasinya. Karena spreadsheet masih kosong, aplikasi akan meminta kamu membuat **akun pertama**.
6. Tambahkan barang lewat **Items → Reference list** atau **Add item**, lalu buatkan akun untuk petugas piket di **Settings → Team accounts → Add**.

Tab `Items`, `Stock Checks`, `Purchases`, `Users`, dan `Settings` dibuat otomatis di spreadsheet. Isinya boleh dibaca kapan saja, tetapi ubah datanya lewat aplikasi supaya ID dan formatnya tetap rapi.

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
- Akun petugas yang sudah tidak bertugas bisa dinonaktifkan lewat **Settings → Team accounts**.

## Kalau sedang offline

Catatan baru tetap bisa disimpan dan langsung terlihat di aplikasi. Begitu internet tersambung lagi, catatan itu otomatis dikirim ke spreadsheet. Bar kuning di bagian atas layar menandakan masih ada catatan yang menunggu dikirim.
