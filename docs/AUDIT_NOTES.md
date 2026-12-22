# Catatan Audit Teknis & Backlog Perbaikan

Dokumen ini mencatat perbandingan antara temuan audit awal pada hasil ekstrak APK dengan kondisi setelah restrukturisasi direktori & modularisasi kode.

## 1. Sudah Diselesaikan pada Tahap Restrukturisasi

| Area | Masalah Awal (Vibe Coding APK) | Status Sekarang |
| :--- | :--- | :--- |
| **Struktur Direktori** | Root tercampur file biner ekstrak APK (`classes*.dex`, `res/`, `lib/`, `META-INF/`) | File biner ekstrak APK lama sudah dibersihkan/dihapus, aset penting diselamatkan ke `public/`, dan source rapi di `src/`. |
| **Monolith `app.js`** | 1 file global ES5 sepanjang 3.286 baris + inline JS di HTML | Dipecah menjadi 31 modul ES terstruktur (`config/`, `core/`, `data/`, `services/`, `modules/`), bebas inline JS. |
| **Fetch Monkey-Patch** | `android-local-api.js` membajak `window.fetch()` & `app.js` membajak `window.alert()` | Dihapus total; diganti `apiClient` + `StorageAdapter` + `showToast()` eksplisit. |
| **Logo Toko Offline** | `<img src="/api/logo">` selalu 404 karena tag `<img>` tidak lewat `window.fetch` | `receiptService.refreshLogoUI()` membaca DataURL langsung dari `settingsRepository`. |
| **Backup Tidak Utuh** | Antrean kiloan, logo, log mesin, dan counter nota terpisah key `localStorage` | Disatukan dalam satu skema DB (`schemaVersion: 2`) dengan migrasi otomatis dari key lama. |
| **Kerentanan XSS di Tabel** | Konkatenasi string `innerHTML` mentah & nilai disisipkan ke `onclick="..."` | Semua teks dinamis di-escape dengan `escapeHtml()` dan event menggunakan `data-*` delegation. |
| **Tanggal Beku (`todayStr`)** | Tanggal dihitung sekali saat page load (stale lewat tengah malam) | Menggunakan fungsi dinamis `getTodayStr()` / `shiftDateStr()`. |
| **Polling & Timer Leak** | `setInterval` jalan tiap 1 detik meski di tab lain & menumpuk saat relogin | Interval disimpan di `appState.timers`, dibersihkan saat logout, dan hanya polling di tab relevan. |

---

## 2. Backlog Perbaikan Lanjutan (Prioritas Berikutnya)

Masalah berikut sengaja dipisahkan dari tahap restrukturisasi direktori agar perubahan logika bisnis dan dependensi eksternal dapat dikaji dan diuji secara terpisah:

### Prioritas Tinggi (Akuntansi & Integritas Data) — SELESAI (MVP #1)
- [x] **Pisahkan Ledger Pembayaran (`paymentLedger`) & `initial_status_bayar` dari `orders`**: Laporan historis kini 100% immutable saat piutang dilunasi di hari berbeda + idempotency guard mencegah pelunasan ganda.
- [x] **Perbaiki Formula Kas Laci untuk Pelunasan Piutang QRIS**: Seluruh perhitungan disatukan di `src/services/accountingService.js` sehingga `KAS FISIK === KAS BERSIH` untuk semua kasus (termasuk pelunasan piutang via QRIS & pelunasan di hari yang sama).
- [x] **Perbaiki Akun Kredit Jurnal Pelunasan Piutang**: Pelunasan piutang kini mengkredit `Piutang Usaha` (tidak lagi mengkredit `Pendapatan Penjualan` dua kali).
- [x] **Rollback Efek Samping Saat Hapus Data**:
  - Hapus order → otomatis mengembalikan stok barang, membersihkan antrean kiloan, & menghapus entri `paymentLedger`.
  - Hapus top-up → otomatis mengurangi saldo member (menolak hapus jika saldo sudah terpakai).
  - Hapus pembelian barang → otomatis mengurangi kembali stok barang (menolak hapus jika stok sudah terjual).
- [x] **Automated Accounting Unit Tests**: 8 skenario uji otomatis tersedia di `tests/accounting-test.html`.

### Prioritas Tinggi (Offline 100% & Native Android)
- [ ] **Bundle Tailwind CSS & Chart.js secara lokal** (via Vite/npm) agar tidak lagi bergantung pada CDN saat perangkat offline.
- [ ] **Migrasi Storage dari `localStorage` ke SQLite / IndexedDB** untuk menghindari batas kapasitas 5–10 MB.
- [ ] **Integrasi Plugin Native Capacitor** untuk download file (`@capacitor/filesystem` + `@capacitor/share`) dan cetak thermal Bluetooth (ESC/POS) serta izin Bluetooth di `AndroidManifest.xml`.

### Prioritas Menengah (Keamanan)
- [ ] **Hapus kredensial default lemah (`123`) & hashing password**: Jika aplikasi naik ke mode client-server atau multi-kasir, gunakan backend auth dengan hashing (`bcrypt`/`argon2`) dan jangan pernah mengirimkan password pada endpoint list user.
