# Arsitektur Software — Papa Lolo Laundry

## 1. Layered Architecture

Aplikasi dibangun dengan pemisahan tanggung jawab (*Separation of Concerns*) dalam 4 layer utama dengan arah dependensi satu arah:

```text
┌──────────────────────────────────────────────────────────┐
│  Presentation & Feature Modules (src/modules/*)          │
│  auth | pos | machines | topup | expenses | master |     │
│  reports | settings                                      │
└───────────────────┬──────────────────────┬───────────────┘
                    │                      │
                    ▼                      ▼
┌──────────────────────────────┐  ┌────────────────────────┐
│  Shared Services             │  │  Core Utilities        │
│  (src/services/*)            │  │  (src/core/*)          │
│  excel | receipt | nota      │  │  state | events | dom  │
│                              │  │  formatters | dialogs  │
└───────────────────┬──────────┘  └────────────────────────┘
                    │
                    ▼
┌──────────────────────────────────────────────────────────┐
│  Data & Repository Layer (src/data/*)                    │
│  apiClient.js ──► Domain Repositories (async contract)   │
└───────────────────┬──────────────────────────────────────┘
                    │
                    ▼
┌──────────────────────────────────────────────────────────┐
│  Storage Adapter (src/data/storage/*)                    │
│  StorageAdapter (interface) ◄── LocalStorageAdapter      │
└──────────────────────────────────────────────────────────┘
```

### Aturan Dependensi Antar-Layer
1. **`src/modules/*`** tidak pernah mengakses `localStorage` secara langsung dan tidak mengimpor modul fitur lain secara ketat; komunikasi lintas modul memakai `eventBus` (`src/core/events.js`).
2. **`src/data/repositories/*`** menyediakan kontrak **asinkron (`async`/`Promise`)** meskipun saat ini didukung oleh `localStorage`. Tujuannya agar perpindahan ke SQLite/IndexedDB/HTTP API tidak perlu mengubah kode UI.
3. **`src/data/storage/storageAdapter.js`** menjadi satu-satunya titik yang mengatur baca/tulis persistensi dan skema database.
4. **`index.html`** tidak memuat inline JavaScript (`onclick`, `onsubmit`, dll.); seluruh event listener didaftarkan oleh masing-masing modul.

---

## 2. Unified Offline Storage Schema (`v2`)

Pada versi APK lama, data tersebar di 5+ key `localStorage` terpisah sehingga backup database tidak utuh. Kini seluruh entitas disatukan dalam satu dokumen terstruktur di `LocalStorageAdapter`:

- `users`, `products`, `customers`, `members`, `topups`, `orders`, `expenses`
- `machines`, `machineLogs`
- `kiloanQueue` *(sebelumnya terpisah di `papaLoloAntreanKiloan_v1`)*
- `logo` *(sebelumnya terpisah di `papaLoloAndroidLogo_v1`)*
- `meta.lastShortNota` *(sebelumnya terpisah di `lastShortNota`)*
- `settings`, `counters`

Migrasi otomatis berjalan satu kali saat `LocalStorageAdapter.normalize()` membaca data lama.

---

## 3. Panduan Migrasi ke Tahap Berikutnya

### Opsi A — Migrasi ke Android Native SQLite (Capacitor Offline-First)
1. Inisialisasi proyek Node + Vite + Capacitor (`npm init`, `vite`, `@capacitor/core`, `@capacitor/android`).
2. Pasang plugin resmi:
   - `@capacitor-community/sqlite` untuk database relasional persisten (mengatasi limit 5–10 MB `localStorage`).
   - `@capacitor/filesystem` + `@capacitor/share` untuk export Excel dan backup JSON agar benar-benar tersimpan di Android.
   - Plugin Bluetooth Thermal Printer (ESC/POS) untuk cetak struk langsung.
3. Buat `SQLiteAdapter` baru di `src/data/storage/` atau implementasi repository berbasis SQL, lalu ganti wiring-nya hanya di `src/data/apiClient.js`.
4. Bundle Tailwind CSS & Chart.js secara lokal lewat Vite agar 100% jalan tanpa internet.

### Opsi B — Migrasi ke Client-Server (Multi-Kasir & IoT ESP8266)
1. Buat folder `backend/` (misalnya Node.js/Express atau Go + PostgreSQL/SQLite).
2. Buat implementasi `HttpApiClient` yang mengimplementasikan kontrak method yang sama dengan `src/data/apiClient.js`.
3. Pindahkan autentikasi ke JWT/session server-side dan password hashing (`bcrypt`/`argon2`).
