import { ROLES } from '../../config/constants.js';
import { getTodayStr } from '../../core/formatters.js';

export function createOrderRepository(storage, auth, audit) {
  return {
    async processOrder(ord) {
      const actor = auth.assertAuthorized();
      const db = storage.read();
      const nota = ord.no_nota_baru || `AA-${db.counters.orderSeq++}`;
      const tglTransaksi = ord.tgl_transaksi || getTodayStr();
      const statusBayar = ord.status_bayar || 'LUNAS';
      const metodeBayar = statusBayar === 'PIUTANG' ? 'PIUTANG' : ord.metode_bayar || 'TUNAI';

      // Pre-validate stock availability before mutating any state (atomic safety)
      for (const it of ord.items || []) {
        const prod = db.products.find((p) => String(p.id) === String(it.id));
        const reqQty = parseFloat(it.qty) || 0;
        if (prod && prod.tipe === 'barang' && (Number(prod.stok) || 0) < reqQty) {
          return {
            status: 'ERROR',
            message: `Stok "${prod.nama}" tidak mencukupi (tersisa ${prod.stok}, diminta ${reqQty}).`,
          };
        }
      }

      const totalVal = Math.max(0, Number(ord.total) || 0);
      const newOrder = {
        no_nota: nota,
        nama_pelanggan: ord.nama_pelanggan,
        no_wa: ord.no_wa || '',
        tgl_transaksi: tglTransaksi,
        tgl_selesai: ord.tgl_selesai || '',
        jam_selesai: ord.jam_selesai || '',
        items: ord.items || [],
        subtotal: Math.max(0, Number(ord.subtotal) || 0),
        diskon: Math.max(0, Number(ord.diskon) || 0),
        total: totalVal,
        // Immutable creation-day snapshot so historical daily reports never drift
        initial_status_bayar: statusBayar,
        initial_metode_bayar: metodeBayar,
        // Current receivable state
        status_bayar: statusBayar,
        metode_bayar: metodeBayar,
        tgl_lunas: statusBayar === 'LUNAS' ? tglTransaksi : null,
        kasir: actor.username,
        kasir_lunas: statusBayar === 'LUNAS' ? actor.username : null,
      };

      // Deduct stock atomically
      (newOrder.items || []).forEach((it) => {
        const prod = db.products.find((p) => String(p.id) === String(it.id));
        if (prod && prod.tipe === 'barang') {
          const nextStock = (Number(prod.stok) || 0) - (parseFloat(it.qty) || 0);
          prod.stok = Math.max(0, Math.round(nextStock * 100) / 100);
        }
      });

      // Record cash/QRIS inflow in immutable paymentLedger when paid immediately
      if (statusBayar === 'LUNAS') {
        if (!Array.isArray(db.paymentLedger)) db.paymentLedger = [];
        db.paymentLedger.unshift({
          id: `PAY-${db.counters.paymentId++}`,
          no_nota: newOrder.no_nota,
          nama_pelanggan: newOrder.nama_pelanggan,
          tanggal: tglTransaksi,
          jenis: 'PENJUALAN_LUNAS',
          metode_bayar: metodeBayar,
          jumlah: totalVal,
          kasir: actor.username,
          createdAt: new Date().toISOString(),
        });
      }

      db.orders.unshift(newOrder);
      storage.write(db);
      return { status: 'SUCCESS', order: newOrder };
    },

    async listPiutang() {
      auth.assertAuthorized();
      return storage.read().orders.filter((o) => o.status_bayar === 'PIUTANG');
    },

    /**
     * Settles an unpaid receivable (PIUTANG -> LUNAS) idempotently,
     * preserving `initial_status_bayar` and appending an immutable `PELUNASAN_PIUTANG` ledger entry.
     */
    async updateStatus({ no_nota, status_bayar, metode_bayar, tgl_lunas }) {
      const actor = auth.assertAuthorized();
      const db = storage.read();
      const found = db.orders.find((o) => o.no_nota === no_nota);
      if (!found) {
        return { status: 'ERROR', message: 'Nota tidak ditemukan.' };
      }

      if (status_bayar === 'LUNAS' && found.status_bayar === 'LUNAS') {
        return { status: 'ERROR', message: `Nota ${no_nota} sudah berstatus LUNAS sebelumnya.` };
      }

      // Preserve creation-day status if missing on legacy record
      if (!found.initial_status_bayar) {
        found.initial_status_bayar = found.status_bayar;
        found.initial_metode_bayar = found.status_bayar === 'PIUTANG' ? 'PIUTANG' : found.metode_bayar || 'TUNAI';
      }

      const settlementDate = tgl_lunas || getTodayStr();
      const settlementMethod = metode_bayar || 'TUNAI';
      const wasPiutang = found.status_bayar === 'PIUTANG';

      found.status_bayar = status_bayar;
      found.metode_bayar = settlementMethod;
      found.tgl_lunas = settlementDate;
      found.kasir_lunas = actor.username;

      if (wasPiutang && status_bayar === 'LUNAS') {
        if (!Array.isArray(db.paymentLedger)) db.paymentLedger = [];
        db.paymentLedger.unshift({
          id: `PAY-${db.counters.paymentId++}`,
          no_nota: found.no_nota,
          nama_pelanggan: found.nama_pelanggan,
          tanggal: settlementDate,
          jenis: 'PELUNASAN_PIUTANG',
          metode_bayar: settlementMethod,
          jumlah: Number(found.total) || 0,
          kasir: actor.username,
          createdAt: new Date().toISOString(),
        });
      }

      storage.write(db);
      audit.record({
        action: 'PIUTANG_SETTLED',
        actor: actor.username,
        target: found.no_nota,
        detail: `${settlementMethod} Rp ${found.total}`,
      });
      return { status: 'SUCCESS' };
    },

    /**
     * Atomically deletes an order AND rolls back all side effects:
     * 1. Restores physical product stock (`barang`)
     * 2. Removes associated entry from Kiloan laundry queue
     * 3. Removes associated entries from `paymentLedger`
     */
    async remove(noNota) {
      const actor = auth.assertAuthorized(ROLES.ADMIN);
      const db = storage.read();
      const found = db.orders.find((o) => o.no_nota === noNota);
      if (!found) {
        return { status: 'ERROR', message: 'Transaksi tidak ditemukan.' };
      }

      // 1. Rollback physical stock
      let restoredItems = 0;
      (found.items || []).forEach((it) => {
        const prod = db.products.find((p) => String(p.id) === String(it.id));
        if (prod && prod.tipe === 'barang') {
          const qty = parseFloat(it.qty) || 0;
          prod.stok = Math.round(((Number(prod.stok) || 0) + qty) * 100) / 100;
          restoredItems++;
        }
      });

      // 2. Rollback kiloan queue
      const prevQueueLen = (db.kiloanQueue || []).length;
      db.kiloanQueue = (db.kiloanQueue || []).filter((q) => q.no_nota !== noNota);
      const removedQueue = prevQueueLen - db.kiloanQueue.length;

      // 3. Rollback paymentLedger
      const prevLedgerLen = (db.paymentLedger || []).length;
      db.paymentLedger = (db.paymentLedger || []).filter((p) => p.no_nota !== noNota);
      const removedLedger = prevLedgerLen - db.paymentLedger.length;

      // 4. Remove order
      db.orders = db.orders.filter((o) => o.no_nota !== noNota);
      storage.write(db);

      audit.record({
        action: 'ORDER_DELETED',
        actor: actor.username,
        target: noNota,
        detail: `Rp ${found.total} | rollback: ${restoredItems} stok, ${removedQueue} antrean, ${removedLedger} ledger`,
      });
      return {
        status: 'SUCCESS',
        message: 'Transaksi dihapus; stok barang, antrean kiloan, & buku kas otomatis di-rollback.',
      };
    },

    async listByDate(tanggal) {
      auth.assertAuthorized();
      const target = tanggal || getTodayStr();
      return storage.read().orders.filter(
        (o) => o.tgl_transaksi === target || o.tgl_lunas === target,
      );
    },

    async listAll() {
      auth.assertAuthorized();
      return storage.read().orders || [];
    },

    async listLedgerByDate(tanggal) {
      auth.assertAuthorized();
      const target = tanggal || getTodayStr();
      return (storage.read().paymentLedger || []).filter((entry) => entry.tanggal === target);
    },

    async listAllLedger() {
      auth.assertAuthorized();
      return storage.read().paymentLedger || [];
    },

    async getMonthlyDailySummary(bulan) {
      auth.assertAuthorized(ROLES.ADMIN);
      const targetMonth = bulan || getTodayStr().substring(0, 7);
      const db = storage.read();
      const mapHarian = {};

      db.orders.forEach((o) => {
        if (o.tgl_transaksi && o.tgl_transaksi.startsWith(targetMonth)) {
          mapHarian[o.tgl_transaksi] = (mapHarian[o.tgl_transaksi] || 0) + (Number(o.total) || 0);
        }
      });

      db.topups.forEach((t) => {
        if (t.tanggal && t.tanggal.startsWith(targetMonth)) {
          mapHarian[t.tanggal] = (mapHarian[t.tanggal] || 0) + (Number(t.jumlah) || 0);
        }
      });

      const harian = Object.keys(mapHarian)
        .sort()
        .map((dt) => ({ tanggal: dt, omset: mapHarian[dt] }));

      return { harian };
    },

    async getYearlyChartSummary(tahun) {
      auth.assertAuthorized(ROLES.ADMIN);
      const targetYear = String(tahun || getTodayStr().substring(0, 4));
      const db = storage.read();
      const omsetMap = {};
      const expMap = {};

      db.orders.forEach((o) => {
        if (o.tgl_transaksi && o.tgl_transaksi.startsWith(`${targetYear}-`)) {
          const m = o.tgl_transaksi.substring(5, 7);
          omsetMap[m] = (omsetMap[m] || 0) + (Number(o.total) || 0);
        }
      });

      db.topups.forEach((t) => {
        if (t.tanggal && t.tanggal.startsWith(`${targetYear}-`)) {
          const m = t.tanggal.substring(5, 7);
          omsetMap[m] = (omsetMap[m] || 0) + (Number(t.jumlah) || 0);
        }
      });

      db.expenses.forEach((ex) => {
        if (ex.tanggal && ex.tanggal.startsWith(`${targetYear}-`)) {
          const m = ex.tanggal.substring(5, 7);
          expMap[m] = (expMap[m] || 0) + (Number(ex.total) || 0);
        }
      });

      return {
        penjualan_barang_jasa: Object.keys(omsetMap).map((k) => ({ bulan: k, total: omsetMap[k] })),
        pengeluaran_bulanan: Object.keys(expMap).map((k) => ({ bulan: k, total: expMap[k] })),
      };
    },
  };
}
