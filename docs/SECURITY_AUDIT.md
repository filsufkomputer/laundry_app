# Audit Keamanan & Autentikasi — Papa Lolo Laundry

Evaluasi ini mengacu pada standar industri **OWASP ASVS v4.0**, **OWASP MASVS (Mobile)**, **OWASP Top 10 (2021)**, dan **NIST SP 800-63B**.

---

## 1. Ringkasan Temuan Audit & Status Pengerasan

| ID | Kerentanan Awal | Standar Referensi | Tingkat | Status | Implementasi Pengerasan |
| :---: | :--- | :--- | :---: | :---: | :--- |
| **C1** | Password disimpan **plaintext** di `localStorage`, dikembalikan oleh `listUsers()`, dan diekspor mentah ke backup | OWASP A02 / MASVS-STORAGE-1 / NIST 800-63B | **Critical** | **Diperbaiki** | Hashing **PBKDF2-HMAC-SHA256** (`210.000` iterasi + 16-byte random salt via Web Crypto API) + *constant-time comparison*. `listUsers()` tidak pernah mengembalikan hash/password. |
| **C2** | Kredensial default lemah hardcoded (`admin / 123`, `kasir / 123`) dan dipajang di UI | OWASP A07 / CWE-798 | **Critical** | **Diperbaiki** | Dihapus total. Instalasi baru menjalankan **First-Time Owner Setup Wizard**; akun lama dari migrasi/restore dengan password lemah dipaksa ganti password (`mustChangePassword`). |
| **C3** | Sesi polos di `localStorage` tanpa expiry & RBAC hanya di CSS (`.admin-only`) | OWASP A01 / CWE-287 / CWE-639 | **Critical** | **Diperbaiki** | Sesi dipindah ke `sessionStorage` dengan **HMAC-SHA256 signed token** (ephemeral key), batas shift **8 jam**, **idle auto-lock 30 menit**, dan **Repository-Level RBAC Guard** (`assertAuthorized`) yang memverifikasi role langsung terhadap DB. |
| **H1** | Tidak ada proteksi *brute-force* / *account lockout* & rentan enumerasi username | OWASP A07 / ASVS 2.2 | **High** | **Diperbaiki** | Lockout otomatis **5 menit setelah 5x gagal login**, dummy PBKDF2 timing equalization untuk username tidak dikenal, dan pesan error generik (`"Username atau password salah."`). |
| **H2** | Tidak ada kebijakan kekuatan password & ganti password tanpa verifikasi password lama | OWASP ASVS 2.1 / CWE-620 | **High** | **Diperbaiki** | Minimal 8 karakter (huruf besar, huruf kecil, angka — atau passphrase ≥ 14 karakter), blacklist password umum, dilarang memuat username, wajib masukkan **Password Saat Ini**, dan rotasi session signing key setelah ganti password. |
| **H3** | Tanpa Content Security Policy (CSP), inline `onerror=`, dan tanpa HTTP Security Headers | OWASP A05 / A08 | **High** | **Diperbaiki (Parsial*)** | Inline `onerror` dihapus, `<meta http-equiv="Content-Security-Policy">` (`object-src 'none'`, `connect-src 'self'`, `base-uri 'self'`) dan `no-referrer` dipasang, plus HTTP headers (`X-Content-Type-Options`, `X-Frame-Options: SAMEORIGIN`, `Permissions-Policy`) di `dev_server.py`. |
| **H4** | Upload logo tanpa validasi magic-bytes, restore JSON rentan *Prototype Pollution*, & Excel Formula Injection | OWASP A03 / A08 / CWE-434 / CWE-1236 / CWE-1321 | **High** | **Diperbaiki** | Logo divalidasi MIME (`PNG/JPG/WEBP` saja — blokir SVG/XSS), batas `512 KB`, & verifikasi *magic bytes*. Restore memakai whitelist skema + `sanitizeObject()` (strip `__proto__`/`constructor`/`prototype`) + batas `8 MB`. Semua ekspor Excel dinetralkan via `sanitizeExcelCell()`. |
| **M1** | Tidak ada Security Audit Trail untuk mendeteksi fraud internal kasir | OWASP A09 | **Medium** | **Diperbaiki** | `auditRepository.js` mencatat hingga 500 event keamanan (`LOGIN_SUCCESS/FAILED/LOCKED`, `PASSWORD_CHANGED`, `USER_*`, `ORDER_DELETED`, `EXPENSE_DELETED`, `PRICE_CHANGED`, `STOCK_ADJUSTED`, `DB_BACKUP/RESTORE`) dan dapat dipantau Admin di tab Setelan. |
| **M2** | File backup JSON berisi PII pelanggan & keuangan dalam bentuk plaintext | MASVS-STORAGE-1 / UU PDP | **Medium** | **Diperbaiki** | Backup database kini terenkripsi **AES-256-GCM + PBKDF2-HMAC-SHA256** dengan passphrase pilihan Admin (`.enc.json`). |
| **M3** | Input password tambah user memakai `type="text"` & tanpa validasi format username | OWASP ASVS 5.1 | **Medium** | **Diperbaiki** | Diubah menjadi `type="password"`, prompt reset/passphrase juga dimasking (`customPasswordPrompt`), dan username divalidasi ketat (`^[a-zA-Z0-9._-]{3,32}$`). |

---

## 2. Batasan Arsitektur Client-Only & Syarat Kepatuhan Produksi Penuh

Sebagai bentuk transparansi standar keamanan siber, ada **batasan fundamental** pada aplikasi yang berjalan 100% di sisi klien (*Offline-First Browser / WebView*) yang **tidak dapat** diselesaikan hanya dengan kode JavaScript di browser:

1. **Ancaman Perangkat Ter-Root / DevTools (*Client-Side Trust Boundary*)**
   - Meskipun sesi ditandatangani HMAC-SHA256 dan RBAC dijaga di layer repository, pengguna yang memiliki akses fisik ke DevTools atau perangkat Android yang di-root tetap dapat memodifikasi runtime JavaScript atau mengosongkan `localStorage`.
   - **Solusi Produksi Multi-Kasir**: Pindahkan autentikasi, verifikasi RBAC, dan database transaksi ke **Backend Server** (`Argon2id` / `bcrypt`, short-lived JWT + `HttpOnly; Secure; SameSite=Strict` refresh cookie, TLS 1.3).
2. **Enkripsi Data-at-Rest di Android (`localStorage` vs SQLCipher + Android Keystore)**
   - Saat ini file backup sudah terenkripsi AES-256-GCM, namun database operasional di browser masih berada di `localStorage` (keterbatasan penyimpanan browser tanpa backend/plugin native).
   - **Solusi APK Produksi Android**:
     - Gunakan `@capacitor-community/sqlite` mode terenkripsi (**SQLCipher**) dengan kunci enkripsi tersimpan di **Android Keystore (Hardware-backed TEE/StrongBox)**.
     - Pada `AndroidManifest.xml` release build: wajib set `android:debuggable="false"`, `android:allowBackup="false"`, `android:usesCleartextTraffic="false"`, serta tandatangani dengan **Release Keystore** (bukan `Android Debug`).
3. **Eliminasi Total CDN Eksternal (*Supply-Chain & Strict CSP*)**
   - Saat ini `index.html` masih memuat Tailwind Play CDN & Chart.js CDN agar bisa langsung dijalankan tanpa Node.js/npm.
   - **Solusi Build Produksi**: Bundle Tailwind CSS, Chart.js, dan font secara lokal melalui **Vite**, sehingga CSP dapat diperketat menjadi `default-src 'self'; script-src 'self'; style-src 'self';` (nol ketergantungan eksternal dan 100% kebal *CDN supply-chain attack*).
