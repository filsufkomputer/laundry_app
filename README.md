# Papa Lolo Laundry — POS & Operational Management

Aplikasi Point of Sale (POS) dan manajemen operasional laundry berbasis **Offline-First Web / Hybrid Mobile (Capacitor)** dengan arsitektur modular ES Modules (tanpa ketergantungan build tools saat pengembangan awal).

## Struktur Direktori

```text
.
├── index.html                  # Entry point aplikasi murni (untuk APK / WebView / Vercel /)
├── preview.html                # Android Device Preview & Live UI/UX Auditor (/preview)
├── manifest.webmanifest        # PWA Manifest agar dapat di-install di HP Android dari Vercel
├── vercel.json                 # Konfigurasi deploy Vercel (HTTP Security Headers & Rewrites)
├── .vercelignore               # Kecualikan skrip lokal & docs internal dari deploy publik
├── capacitor.config.json       # Konfigurasi mobile Capacitor
├── .gitignore                  # Daftar file/folder yang diabaikan Git
├── .editorconfig               # Standar format penulisan kode
├── docs/
│   ├── ARCHITECTURE.md         # Blueprint arsitektur & panduan migrasi storage/API
│   └── AUDIT_NOTES.md          # Catatan perbaikan struktural & backlog audit teknis
├── public/
│   ├── assets/
│   │   ├── icons/              # Ikon aplikasi (diselamatkan dari APK)
│   │   └── splash/             # Splash screen aplikasi
│   ├── styles/
│   │   ├── main.css            # Styling global UI
│   │   └── print.css           # Styling cetak struk thermal 58mm / 80mm
│   └── vendor/
│       └── xlsx.full.min.js    # Library SheetJS lokal (export/import Excel offline)
├── src/
│   ├── main.js                 # Bootstrapper aplikasi, navigasi tab, lifecycle polling
│   ├── config/
│   │   └── constants.js        # Konstanta aplikasi, storage keys, role, event names
│   ├── core/
│   │   ├── state.js            # Runtime UI state terpusat
│   │   ├── events.js           # Pub/Sub EventBus untuk decoupling antar modul
│   │   ├── formatters.js       # Format Rupiah, tanggal dinamis, alignment struk
│   │   ├── dom.js              # Safe DOM helper & HTML escaping (anti-XSS)
│   │   └── dialogs.js          # Toast non-blocking, customConfirm, customPrompt
│   ├── data/
│   │   ├── apiClient.js        # Titik akses tunggal seluruh repository
│   │   ├── storage/
│   │   │   ├── storageAdapter.js       # Kontrak abstrak StorageAdapter & seed DB
│   │   │   └── localStorageAdapter.js  # Implementasi offline localStorage + migrasi data lama
│   │   └── repositories/       # 9 repository per domain (auth, products, orders, dll.)
│   ├── services/
│   │   ├── excelService.js     # Generator workbook Excel & download helper
│   │   ├── receiptService.js   # Formatter struk thermal, pratinjau, & manajemen logo
│   │   └── notaService.js      # Generator nomor nota pendek (AA-1 .. AB-1)
│   └── modules/
│       ├── auth/               # Login, sesi, RBAC UI, ganti password
│       ├── pos/                # Kasir, keranjang, pembayaran, piutang, antrean kiloan
│       ├── machines/           # Monitoring Washer/Dryer & log penggunaan mesin
│       ├── topup/              # Top-up & registrasi member RFID + import Excel
│       ├── expenses/           # Pembelian stok barang & pengeluaran operasional
│       ├── master/             # CRUD Produk, Pelanggan, Member, User
│       ├── reports/            # Laporan Harian, Bulanan, Tahunan, & grafik Chart.js
│       └── settings/           # Identitas toko, logo, printer, tarif, backup/restore
├── tools/
│   ├── dev_server.py           # Local dev server (no-cache) untuk pengujian Android UI/UX
│   └── android-preview/        # CSS & JS frame emulator Android + Live UI/UX Auditor
└── tests/
    └── smoke_check.py          # Skrip verifikasi integritas modul, DOM ID, & aset
```

## Cara Menjalankan Secara Lokal (Mode Preview Android)

Jalankan local dev server bawaan (tanpa Node.js/npm dan bebas masalah cache browser):

```bash
python3 tools/dev_server.py
```

Lalu buka di browser:
- **Android UI/UX Preview (Frame HP/Tablet + Auditor)**: `http://localhost:8000/preview.html`
- **Tampilan Aplikasi Fullscreen**: `http://localhost:8000/index.html`

> Alternatif standar: `python3 -m http.server 8000` lalu buka `http://localhost:8000/preview.html`.

### Aktivasi Akun Pertama (Zero Default Credentials)
Aplikasi tidak lagi menggunakan password bawaan lemah (`admin / 123`). Saat pertama kali dibuka pada perangkat baru, halaman **Aktivasi Pertama** akan meminta pemilik toko membuat akun **Administrator** dengan password kuat (minimal 8 karakter kombinasi huruf besar, huruf kecil, dan angka). Akun kasir tambahan dapat dibuat dari menu **Setelan → Manajemen Akun**.

## Deploy & Uji Coba di Vercel

Proyek ini menggunakan **Native ES Modules (Zero Build)** sehingga dapat langsung di-deploy ke Vercel tanpa langkah build Node.js:

### Opsi 1 — Via GitHub + Dashboard Vercel (Paling Mudah)
1. Inisialisasi Git & push ke repository GitHub:
   ```bash
   git init
   git add .
   git commit -m "chore: initial modular Papa Lolo Laundry MVP"
   git branch -M main
   git remote add origin <URL_REPO_GITHUB_ANDA>
   git push -u origin main
   ```
2. Buka [vercel.com/new](https://vercel.com/new), impor repository tersebut, biarkan **Framework Preset: Other** dan **Build Command** kosong, lalu klik **Deploy**.

### Opsi 2 — Langsung via Vercel CLI (jika Node.js terpasang)
```bash
npx vercel
```

### URL Uji Coba Setelah Deploy di Vercel
- **Aplikasi Utama (buka langsung di HP Android / install PWA)**: `https://<domain-anda>.vercel.app/`
- **Android Frame Preview + Live UI/UX Auditor (di laptop)**: `https://<domain-anda>.vercel.app/preview`
- **Automated Accounting Unit Tests (8 skenario)**: `https://<domain-anda>.vercel.app/tests/accounting`

> **Catatan Uji Coba**: Karena Vercel berjalan di atas **HTTPS**, Web Crypto API (`PBKDF2-SHA256`, `HMAC-SHA256`, `AES-256-GCM`) berjalan penuh di HP Android maupun desktop. Data tersimpan lokal di browser masing-masing perangkat uji (`localStorage`).

## Menjalankan Pemeriksaan Integritas

```bash
python3 tests/smoke_check.py
```

## Dokumentasi Lanjutan
- [Arsitektur & Panduan Migrasi](docs/ARCHITECTURE.md)
- [Audit Keamanan & Autentikasi (OWASP / NIST)](docs/SECURITY_AUDIT.md)
- [Catatan Audit & Backlog Teknis](docs/AUDIT_NOTES.md)
