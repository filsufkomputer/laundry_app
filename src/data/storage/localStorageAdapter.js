import { DEFAULT_SETTINGS, STORAGE_KEYS } from '../../config/constants.js';
import { sanitizeObject } from '../../core/security.js';
import { createDefaultDB, createDefaultMachines, StorageAdapter } from './storageAdapter.js';

function safeParseJson(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Offline-first localStorage implementation of StorageAdapter.
 * Automatically normalizes & migrates legacy scattered keys into a single unified schema.
 */
export class LocalStorageAdapter extends StorageAdapter {
  constructor(storageKey = STORAGE_KEYS.DB) {
    super();
    this.storageKey = storageKey;
  }

  normalize(parsed) {
    const cleanInput = parsed && typeof parsed === 'object' ? sanitizeObject(parsed) : {};
    const def = createDefaultDB();
    const db = {
      schemaVersion: 4,
      users: Array.isArray(cleanInput.users) ? cleanInput.users : def.users,
      products: Array.isArray(cleanInput.products) ? cleanInput.products : def.products,
      customers: Array.isArray(cleanInput.customers) ? cleanInput.customers : def.customers,
      members: Array.isArray(cleanInput.members) ? cleanInput.members : [],
      topups: Array.isArray(cleanInput.topups) ? cleanInput.topups : [],
      orders: Array.isArray(cleanInput.orders) ? cleanInput.orders : [],
      paymentLedger: Array.isArray(cleanInput.paymentLedger) ? cleanInput.paymentLedger : [],
      expenses: Array.isArray(cleanInput.expenses) ? cleanInput.expenses : [],
      machines:
        Array.isArray(cleanInput.machines) && cleanInput.machines.length > 0
          ? cleanInput.machines
          : createDefaultMachines(),
      machineLogs: Array.isArray(cleanInput.machineLogs) ? cleanInput.machineLogs : [],
      kiloanQueue: Array.isArray(cleanInput.kiloanQueue) ? cleanInput.kiloanQueue : [],
      auditLogs: Array.isArray(cleanInput.auditLogs) ? cleanInput.auditLogs : [],
      authLockouts:
        cleanInput.authLockouts && typeof cleanInput.authLockouts === 'object' && !Array.isArray(cleanInput.authLockouts)
          ? cleanInput.authLockouts
          : {},
      logo: typeof cleanInput.logo === 'string' && cleanInput.logo.startsWith('data:image/') ? cleanInput.logo : '',
      settings: {
        ...DEFAULT_SETTINGS,
        ...((cleanInput && cleanInput.settings) || {}),
      },
      counters: {
        ...def.counters,
        ...((cleanInput && cleanInput.counters) || {}),
      },
      meta: {
        ...def.meta,
        ...((cleanInput && cleanInput.meta) || {}),
      },
    };

    // Backfill immutable initial_status_bayar & paymentLedger for legacy orders
    const ledgerNotas = new Set(db.paymentLedger.map((entry) => entry.no_nota));
    db.orders.forEach((order) => {
      if (!order.initial_status_bayar) {
        const wasDeferred =
          order.status_bayar === 'PIUTANG' ||
          Boolean(order.tgl_lunas && order.tgl_transaksi && order.tgl_lunas !== order.tgl_transaksi);
        order.initial_status_bayar = wasDeferred ? 'PIUTANG' : 'LUNAS';
        order.initial_metode_bayar = wasDeferred ? 'PIUTANG' : order.metode_bayar || 'TUNAI';
      }
      if (!order.initial_metode_bayar) {
        order.initial_metode_bayar =
          order.initial_status_bayar === 'PIUTANG' ? 'PIUTANG' : order.metode_bayar || 'TUNAI';
      }

      if (order.status_bayar === 'LUNAS' && !ledgerNotas.has(order.no_nota)) {
        const isSettlement = order.initial_status_bayar === 'PIUTANG';
        db.paymentLedger.push({
          id: `PAY-${db.counters.paymentId++}`,
          no_nota: order.no_nota,
          nama_pelanggan: order.nama_pelanggan || '-',
          tanggal: order.tgl_lunas || order.tgl_transaksi,
          jenis: isSettlement ? 'PELUNASAN_PIUTANG' : 'PENJUALAN_LUNAS',
          metode_bayar: order.metode_bayar || 'TUNAI',
          jumlah: Number(order.total) || 0,
          kasir: order.kasir_lunas || order.kasir || 'Admin',
          createdAt: new Date().toISOString(),
        });
        ledgerNotas.add(order.no_nota);
      }
    });

    // One-time migration from legacy separate localStorage keys (from old APK)
    if (!db.logo) {
      const legacyLogo = localStorage.getItem(STORAGE_KEYS.LEGACY_LOGO);
      if (legacyLogo && legacyLogo.startsWith('data:image/')) db.logo = legacyLogo;
    }
    if (db.kiloanQueue.length === 0) {
      const legacyQueue = safeParseJson(localStorage.getItem(STORAGE_KEYS.LEGACY_KILOAN), []);
      if (Array.isArray(legacyQueue) && legacyQueue.length > 0) {
        db.kiloanQueue = legacyQueue;
      }
    }
    if (db.machineLogs.length === 0) {
      const legacyLogs = safeParseJson(localStorage.getItem(STORAGE_KEYS.LEGACY_LOG_MESIN), []);
      if (Array.isArray(legacyLogs) && legacyLogs.length > 0) {
        db.machineLogs = legacyLogs;
      }
    }
    if (!db.meta.lastShortNota) {
      const legacyNota = localStorage.getItem(STORAGE_KEYS.LEGACY_LAST_NOTA);
      if (legacyNota) db.meta.lastShortNota = legacyNota;
    }

    return db;
  }

  read() {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) {
        const initial = this.normalize(createDefaultDB());
        this.write(initial);
        return initial;
      }
      return this.normalize(JSON.parse(raw));
    } catch (err) {
      console.error('[LocalStorageAdapter] Failed to read DB:', err);
      return createDefaultDB();
    }
  }

  write(db) {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(db));
      return { ok: true };
    } catch (err) {
      console.error('[LocalStorageAdapter] Failed to write DB (possible QuotaExceededError):', err);
      return { ok: false, error: err };
    }
  }

  exportSnapshot() {
    return this.read();
  }

  importSnapshot(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new Error('Format file backup tidak valid (harus berupa objek JSON database).');
    }
    const normalized = this.normalize(payload);
    const result = this.write(normalized);
    if (!result.ok) {
      throw new Error('Penyimpanan penuh saat memulihkan database.');
    }
    return normalized;
  }
}
