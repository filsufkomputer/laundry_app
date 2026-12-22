import { DEFAULT_SETTINGS } from '../../config/constants.js';

/**
 * Factory helpers for initial offline database schema.
 */
export function createDefaultMachines() {
  const list = [];
  for (let i = 1; i <= 10; i++) {
    list.push({
      id: `W${i}`,
      nama_mesin: `Washer ${i}`,
      tipe: 'Washer',
      status: 'STANDBY',
      sisa_waktu: 0,
      end_time: null,
    });
  }
  for (let j = 1; j <= 10; j++) {
    list.push({
      id: `D${j}`,
      nama_mesin: `Dryer ${j}`,
      tipe: 'Dryer',
      status: 'STANDBY',
      sisa_waktu: 0,
      end_time: null,
    });
  }
  return list;
}

export function createDefaultDB() {
  return {
    schemaVersion: 4,
    // ZERO hardcoded default credentials — first-time launch runs Owner Admin Setup Wizard
    users: [],
    products: [
      { id: 1, tipe: 'jasa', nama: 'Cuci Kering Lipat', satuan: 'kg', harga_beli: 0, harga_jual: 7000, stok: 0 },
      { id: 2, tipe: 'jasa', nama: 'Cuci Setrika', satuan: 'kg', harga_beli: 0, harga_jual: 10000, stok: 0 },
      { id: 3, tipe: 'barang', nama: 'Detergen Sachet', satuan: 'pcs', harga_beli: 1000, harga_jual: 2000, stok: 50 },
    ],
    customers: [
      { id: 1, nama: 'Pelanggan Umum', no_wa: '', alamat: '-' },
    ],
    members: [],
    topups: [],
    orders: [],
    paymentLedger: [],
    expenses: [],
    machines: createDefaultMachines(),
    machineLogs: [],
    kiloanQueue: [],
    auditLogs: [],
    authLockouts: {},
    logo: '',
    meta: {
      lastShortNota: '',
    },
    settings: { ...DEFAULT_SETTINGS },
    counters: {
      productId: 4,
      customerId: 2,
      topupId: 1,
      expenseId: 1,
      orderSeq: 1,
      paymentId: 1,
    },
  };
}

/**
 * Abstract StorageAdapter contract.
 * Replace LocalStorageAdapter with SQLiteAdapter or HttpApiAdapter without changing UI modules.
 */
export class StorageAdapter {
  read() {
    throw new Error('StorageAdapter.read() must be implemented');
  }

  write(_db) {
    throw new Error('StorageAdapter.write() must be implemented');
  }

  exportSnapshot() {
    throw new Error('StorageAdapter.exportSnapshot() must be implemented');
  }

  importSnapshot(_payload) {
    throw new Error('StorageAdapter.importSnapshot() must be implemented');
  }
}
