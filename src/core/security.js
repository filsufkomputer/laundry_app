/**
 * Industry-standard client-side cryptographic & input security primitives.
 * Built on Web Crypto API (PBKDF2-HMAC-SHA256, HMAC-SHA256, AES-256-GCM).
 * Aligns with OWASP Password Storage Cheat Sheet & NIST SP 800-63B.
 */

const PBKDF2_ITERATIONS = 210000;
const SALT_BYTES = 16;
const HASH_BITS = 256;
const HASH_PREFIX = 'pbkdf2_sha256';
const ENCRYPTED_BACKUP_MAGIC = 'PAPALOLO_ENC_V1';

const COMMON_WEAK_PASSWORDS = new Set([
  '123', '1234', '12345', '123456', '12345678', '123456789', '1234567890',
  'password', 'password123', 'admin', 'admin123', 'kasir', 'kasir123',
  'qwerty', 'qwerty123', 'laundry', 'laundry123', 'papalolo', 'papalolo123',
  '00000000', '11111111', 'abcd1234', 'letmein1',
]);

const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_LOGO_BYTES = 512 * 1024; // 512 KB
const MAX_BACKUP_BYTES = 8 * 1024 * 1024; // 8 MB

let sessionSigningKeyPromise = null;

function ensureWebCrypto() {
  if (!window.crypto || !window.crypto.subtle) {
    throw new Error(
      'Web Crypto API tidak tersedia. Buka aplikasi melalui HTTPS atau http://localhost.',
    );
  }
  return window.crypto;
}

function bytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Constant-time comparison to mitigate timing side-channel attacks.
 */
export function timingSafeEqual(a, b) {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array)) return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function isHashedPassword(value) {
  return typeof value === 'string' && value.startsWith(`${HASH_PREFIX}$`);
}

/**
 * Hashes a password with PBKDF2-HMAC-SHA256 (210,000 iterations, 16-byte random salt).
 */
export async function hashPassword(password) {
  const cryptoApi = ensureWebCrypto();
  const encoder = new TextEncoder();
  const salt = cryptoApi.getRandomValues(new Uint8Array(SALT_BYTES));

  const keyMaterial = await cryptoApi.subtle.importKey(
    'raw',
    encoder.encode(String(password)),
    'PBKDF2',
    false,
    ['deriveBits'],
  );

  const derivedBits = await cryptoApi.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    HASH_BITS,
  );

  const hashBytes = new Uint8Array(derivedBits);
  return `${HASH_PREFIX}$${PBKDF2_ITERATIONS}$${bytesToBase64(salt)}$${bytesToBase64(hashBytes)}`;
}

/**
 * Verifies a password against a stored PBKDF2-HMAC-SHA256 digest in constant time.
 */
export async function verifyPassword(password, storedDigest) {
  if (!isHashedPassword(storedDigest)) return false;
  const parts = storedDigest.split('$');
  if (parts.length !== 4) return false;

  const iterations = parseInt(parts[1], 10);
  if (Number.isNaN(iterations) || iterations < 100000) return false;

  const cryptoApi = ensureWebCrypto();
  const encoder = new TextEncoder();
  const salt = base64ToBytes(parts[2]);
  const expectedHash = base64ToBytes(parts[3]);

  const keyMaterial = await cryptoApi.subtle.importKey(
    'raw',
    encoder.encode(String(password)),
    'PBKDF2',
    false,
    ['deriveBits'],
  );

  const derivedBits = await cryptoApi.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    expectedHash.length * 8,
  );

  return timingSafeEqual(new Uint8Array(derivedBits), expectedHash);
}

/**
 * Validates username syntax (OWASP ASVS 5.1).
 */
export function validateUsername(username) {
  const clean = String(username || '').trim();
  if (!/^[a-zA-Z0-9._-]{3,32}$/.test(clean)) {
    return {
      valid: false,
      message: 'Username harus 3-32 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).',
    };
  }
  return { valid: true, value: clean };
}

/**
 * Enforces NIST SP 800-63B & OWASP ASVS password strength rules.
 */
export function validatePasswordStrength(password, username = '') {
  const pwd = String(password || '');
  if (pwd.length < 8) {
    return { valid: false, score: 0, message: 'Password minimal 8 karakter.' };
  }
  if (pwd.length > 128) {
    return { valid: false, score: 0, message: 'Password maksimal 128 karakter.' };
  }
  if (COMMON_WEAK_PASSWORDS.has(pwd.toLowerCase())) {
    return { valid: false, score: 1, message: 'Password terlalu umum dan mudah ditebak.' };
  }
  const cleanUser = String(username || '').trim().toLowerCase();
  if (cleanUser.length >= 3 && pwd.toLowerCase().includes(cleanUser)) {
    return { valid: false, score: 1, message: 'Password tidak boleh mengandung username.' };
  }

  const hasLower = /[a-z]/.test(pwd);
  const hasUpper = /[A-Z]/.test(pwd);
  const hasDigit = /\d/.test(pwd);
  const hasSymbol = /[^a-zA-Z0-9]/.test(pwd);

  // Accept strong passphrase (>= 14 chars with at least 2 char classes) OR standard strong password (upper + lower + digit)
  const classCount = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;
  const isStrongPassphrase = pwd.length >= 14 && classCount >= 2;
  const isStandardStrong = hasLower && hasUpper && hasDigit;

  if (!isStandardStrong && !isStrongPassphrase) {
    return {
      valid: false,
      score: 2,
      message: 'Password harus kombinasi huruf besar, huruf kecil, dan angka (atau passphrase minimal 14 karakter).',
    };
  }

  const score = pwd.length >= 12 && classCount >= 3 ? 4 : 3;
  return { valid: true, score, message: 'Password kuat.' };
}

/**
 * Ephemeral per-boot HMAC-SHA256 signing key for session integrity.
 */
async function getSessionSigningKey() {
  if (!sessionSigningKeyPromise) {
    const cryptoApi = ensureWebCrypto();
    sessionSigningKeyPromise = cryptoApi.subtle.generateKey(
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign', 'verify'],
    );
  }
  return sessionSigningKeyPromise;
}

export function resetSessionSigningKey() {
  sessionSigningKeyPromise = null;
}

export function generateSecureId() {
  const cryptoApi = ensureWebCrypto();
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  return bytesToBase64(bytes);
}

export async function signSessionPayload(payload) {
  const cryptoApi = ensureWebCrypto();
  const key = await getSessionSigningKey();
  const bodyB64 = bytesToBase64(new TextEncoder().encode(JSON.stringify(payload)));
  const sigBuf = await cryptoApi.subtle.sign('HMAC', key, new TextEncoder().encode(bodyB64));
  const sigB64 = bytesToBase64(new Uint8Array(sigBuf));
  return `${bodyB64}.${sigB64}`;
}

export async function verifySessionToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [bodyB64, sigB64] = token.split('.');
  if (!bodyB64 || !sigB64) return null;

  try {
    const cryptoApi = ensureWebCrypto();
    const key = await getSessionSigningKey();
    const valid = await cryptoApi.subtle.verify(
      'HMAC',
      key,
      base64ToBytes(sigB64),
      new TextEncoder().encode(bodyB64),
    );
    if (!valid) return null;
    const json = new TextDecoder().decode(base64ToBytes(bodyB64));
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/**
 * AES-256-GCM authenticated encryption for database backups (protects PII & finance data at rest).
 */
export async function encryptBackupObject(dataObj, passphrase) {
  const pwdCheck = validatePasswordStrength(passphrase);
  if (!pwdCheck.valid) {
    throw new Error(`Passphrase enkripsi terlalu lemah: ${pwdCheck.message}`);
  }

  const cryptoApi = ensureWebCrypto();
  const encoder = new TextEncoder();
  const salt = cryptoApi.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = cryptoApi.getRandomValues(new Uint8Array(12));

  const keyMaterial = await cryptoApi.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );

  const aesKey = await cryptoApi.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  );

  const plaintext = encoder.encode(JSON.stringify(dataObj));
  const ciphertext = await cryptoApi.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, plaintext);

  return {
    format: ENCRYPTED_BACKUP_MAGIC,
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-HMAC-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
    createdAt: new Date().toISOString(),
  };
}

export function isEncryptedBackupEnvelope(obj) {
  return Boolean(
    obj &&
      typeof obj === 'object' &&
      obj.format === ENCRYPTED_BACKUP_MAGIC &&
      typeof obj.ciphertext === 'string' &&
      typeof obj.salt === 'string' &&
      typeof obj.iv === 'string',
  );
}

export async function decryptBackupEnvelope(envelope, passphrase) {
  if (!isEncryptedBackupEnvelope(envelope)) {
    throw new Error('Format file backup terenkripsi tidak valid.');
  }

  const cryptoApi = ensureWebCrypto();
  const encoder = new TextEncoder();
  const salt = base64ToBytes(envelope.salt);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ciphertext);
  const iterations = Math.max(100000, parseInt(envelope.iterations, 10) || PBKDF2_ITERATIONS);

  const keyMaterial = await cryptoApi.subtle.importKey(
    'raw',
    encoder.encode(String(passphrase || '')),
    'PBKDF2',
    false,
    ['deriveKey'],
  );

  const aesKey = await cryptoApi.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  );

  try {
    const plainBuf = await cryptoApi.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, ciphertext);
    const parsed = JSON.parse(new TextDecoder().decode(plainBuf));
    return sanitizeObject(parsed);
  } catch {
    throw new Error('Passphrase salah atau file backup telah dimodifikasi/rusak.');
  }
}

/**
 * Strips prototype-pollution keys (__proto__, constructor, prototype) recursively.
 */
export function sanitizeObject(value) {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeObject(item));
  }
  if (value && typeof value === 'object') {
    const clean = {};
    Object.keys(value).forEach((key) => {
      if (FORBIDDEN_KEYS.has(key)) return;
      clean[key] = sanitizeObject(value[key]);
    });
    return clean;
  }
  return value;
}

/**
 * Validates uploaded logo image via MIME, size limit, and magic-byte signature (blocks SVG/XSS).
 */
export async function validateLogoImageFile(file) {
  if (!file) return { valid: false, message: 'File logo kosong.' };
  if (!ALLOWED_IMAGE_MIMES.has(file.type)) {
    return { valid: false, message: 'Format tidak didukung. Hanya izinkan PNG, JPG, atau WEBP.' };
  }
  if (file.size > MAX_LOGO_BYTES) {
    return { valid: false, message: 'Ukuran logo maksimal 512 KB.' };
  }

  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  const isWebp =
    head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46 &&
    head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50;

  if (!isPng && !isJpeg && !isWebp) {
    return { valid: false, message: 'Isi file bukan gambar PNG/JPG/WEBP yang valid.' };
  }
  return { valid: true };
}

export function validateBackupFileSize(file) {
  if (!file) return { valid: false, message: 'File backup kosong.' };
  if (file.size > MAX_BACKUP_BYTES) {
    return { valid: false, message: 'Ukuran file backup melebihi batas maksimal 8 MB.' };
  }
  return { valid: true };
}

/**
 * Neutralizes CSV / Excel Formula Injection (CWE-1236) on untrusted string cells.
 */
export function sanitizeExcelCell(value) {
  if (typeof value !== 'string') return value;
  if (/^[=+\-@\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}
