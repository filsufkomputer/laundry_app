import { ROLES } from '../../config/constants.js';
import { getTodayStr } from '../../core/formatters.js';

export function createExpenseRepository(storage, auth, audit) {
  return {
    async list() {
      auth.assertAuthorized();
      return storage.read().expenses;
    },

    async addStockPurchase({ tanggal, product_id, satuan, jumlah, total }) {
      const actor = auth.assertAuthorized();
      const db = storage.read();
      const prod = db.products.find((p) => String(p.id) === String(product_id));
      const qty = Math.max(0, parseFloat(jumlah) || 0);
      if (prod) {
        prod.stok = Math.round(((Number(prod.stok) || 0) + qty) * 100) / 100;
      }
      db.expenses.unshift({
        id: db.counters.expenseId++,
        tanggal: tanggal || getTodayStr(),
        kategori: 'Pembelian Barang',
        product_id: prod ? prod.id : product_id || null,
        keterangan: prod ? prod.nama : 'Barang',
        jumlah: qty,
        satuan: satuan || prod?.satuan || 'pcs',
        total: Math.max(0, parseFloat(total) || 0),
        user: actor.username,
      });
      storage.write(db);
      return { status: 'SUCCESS', message: 'Pembelian disimpan & stok bertambah!' };
    },

    async addOperationalExpense({ tanggal, keterangan, total }) {
      const actor = auth.assertAuthorized();
      const db = storage.read();
      db.expenses.unshift({
        id: db.counters.expenseId++,
        tanggal: tanggal || getTodayStr(),
        kategori: 'Lain-lain',
        keterangan: keterangan || '-',
        jumlah: 1,
        satuan: '-',
        total: Math.max(0, parseFloat(total) || 0),
        user: actor.username,
      });
      storage.write(db);
      return { status: 'SUCCESS', message: 'Pengeluaran lain berhasil disimpan!' };
    },

    /**
     * Atomically deletes an expense record AND rolls back physical stock
     * when deleting a 'Pembelian Barang' stock purchase entry.
     */
    async remove(id) {
      const actor = auth.assertAuthorized(ROLES.ADMIN);
      const db = storage.read();
      const found = db.expenses.find((x) => String(x.id) === String(id));
      if (!found) {
        return { status: 'ERROR', message: 'Catatan pengeluaran tidak ditemukan.' };
      }

      let rollbackNote = '';
      if (found.kategori === 'Pembelian Barang') {
        const qty = parseFloat(found.jumlah) || 0;
        const prod =
          (found.product_id !== undefined && found.product_id !== null
            ? db.products.find((p) => String(p.id) === String(found.product_id))
            : null) ||
          db.products.find((p) => p.tipe === 'barang' && p.nama === found.keterangan);

        if (prod) {
          const currentStock = Number(prod.stok) || 0;
          if (currentStock < qty) {
            return {
              status: 'ERROR',
              message: `Tidak dapat menghapus: stok "${prod.nama}" saat ini (${currentStock}) kurang dari jumlah pembelian (${qty}) karena sebagian stok sudah terpakai.`,
            };
          }
          prod.stok = Math.round((currentStock - qty) * 100) / 100;
          rollbackNote = ` | rollback stok ${prod.nama}: ${currentStock} -> ${prod.stok}`;
        }
      }

      db.expenses = db.expenses.filter((x) => String(x.id) !== String(id));
      storage.write(db);

      audit.record({
        action: 'EXPENSE_DELETED',
        actor: actor.username,
        target: `EXP-${id}`,
        detail: `${found.keterangan} (Rp ${found.total})${rollbackNote}`,
      });
      return {
        status: 'SUCCESS',
        message:
          found.kategori === 'Pembelian Barang'
            ? 'Pembelian barang dihapus & stok otomatis dikurangi kembali.'
            : 'Catatan pengeluaran dihapus.',
      };
    },
  };
}
