export const APP_META = Object.freeze({
  id: 'com.papalolo.laundry',
  name: 'Papa Lolo Laundry',
  version: '2.0.0-modular',
});

export const STORAGE_KEYS = Object.freeze({
  DB: 'papaLoloAndroidDB_v1',
  LEGACY_LOGO: 'papaLoloAndroidLogo_v1',
  LEGACY_KILOAN: 'papaLoloAntreanKiloan_v1',
  LEGACY_LOG_MESIN: 'papaLoloLogTapMesin_v1',
  LEGACY_LAST_NOTA: 'lastShortNota',
  LEGACY_SESSION_USER: 'currentUser',
  LEGACY_SESSION_ROLE: 'currentUserRole',
  SESSION_TOKEN: 'papaLoloSessionToken_v2',
});

export const SECURITY_POLICY = Object.freeze({
  MAX_LOGIN_ATTEMPTS: 5,
  LOCKOUT_MS: 5 * 60 * 1000, // 5 menit
  SESSION_TTL_MS: 8 * 60 * 60 * 1000, // 8 jam (1 shift kasir)
  IDLE_TIMEOUT_MS: 30 * 60 * 1000, // 30 menit idle auto-lock
});

export const ROLES = Object.freeze({
  ADMIN: 'admin',
  KASIR: 'kasir',
});

export const PAYMENT_STATUS = Object.freeze({
  LUNAS: 'LUNAS',
  PIUTANG: 'PIUTANG',
});

export const PAYMENT_METHODS = Object.freeze({
  TUNAI: 'TUNAI',
  QRIS: 'QRIS',
  PIUTANG: 'PIUTANG',
});

export const KILOAN_STAGES = Object.freeze({
  PROSES: 'PROSES',
  SELESAI: 'SELESAI',
  DELIVER: 'DELIVER',
});

export const DEFAULT_SETTINGS = Object.freeze({
  laundryNama: 'PAPA LOLO LAUNDRY',
  laundryAlamat: 'Krian, Sidoarjo',
  laundryTelp: '0812-3456-7890',
  strukFooter: 'TERIMA KASIH\nBarang yang tidak diambil > 30 hari\ndi luar tanggung jawab kami.',
  printerName: '',
  printerType: 'bluetooth',
  printerWidth: '58',
  rfidReader: 'USB HID Keyboard Wedge (Default)',
  hargaWash: '10000',
  hargaDryer: '10000',
  washTime: '30',
  dryerTime: '30',
});

export const MONTH_NAMES = Object.freeze([
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]);

export const MONTH_SHORT_NAMES = Object.freeze([
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
]);

export const EVENTS = Object.freeze({
  AUTH_LOGIN: 'auth:login',
  AUTH_LOGOUT: 'auth:logout',
  TAB_CHANGED: 'tab:changed',
  VIEW_CHANGED: 'view:changed',
  CART_CHANGED: 'cart:changed',
  ORDER_CHANGED: 'order:changed',
  EXPENSE_CHANGED: 'expense:changed',
  TOPUP_CHANGED: 'topup:changed',
  PRODUCT_CHANGED: 'product:changed',
  CUSTOMER_CHANGED: 'customer:changed',
  MEMBER_CHANGED: 'member:changed',
  USER_CHANGED: 'user:changed',
  SETTINGS_CHANGED: 'settings:changed',
});
