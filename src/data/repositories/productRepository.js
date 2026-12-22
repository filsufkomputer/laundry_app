import { ROLES } from '../../config/constants.js';

export function createProductRepository(storage, auth, audit) {
  return {
    async list() {
      auth.assertAuthorized();
      return storage.read().products;
    },

    async add({ tipe, nama, satuan, harga_beli, harga_jual, stok }) {
      const actor = auth.assertAuthorized(ROLES.ADMIN);
      const db = storage.read();
      const item = {
        id: db.counters.productId++,
        tipe,
        nama,
        satuan,
        harga_beli: Number(harga_beli) || 0,
        harga_jual: Number(harga_jual) || 0,
        stok: Number(stok) || 0,
      };
      db.products.push(item);
      storage.write(db);
      audit.record({ action: 'PRODUCT_CREATED', actor: actor.username, target: item.nama });
      return { status: 'SUCCESS', product: item };
    },

    async remove(id) {
      const actor = auth.assertAuthorized(ROLES.ADMIN);
      const db = storage.read();
      const found = db.products.find((p) => String(p.id) === String(id));
      db.products = db.products.filter((p) => String(p.id) !== String(id));
      storage.write(db);
      audit.record({ action: 'PRODUCT_DELETED', actor: actor.username, target: found?.nama || String(id) });
      return { status: 'SUCCESS' };
    },

    async updateStock(id, stok) {
      const actor = auth.assertAuthorized(ROLES.ADMIN);
      const db = storage.read();
      const found = db.products.find((p) => String(p.id) === String(id));
      if (found) {
        const prev = found.stok;
        found.stok = Math.max(0, parseFloat(stok) || 0);
        storage.write(db);
        audit.record({
          action: 'STOCK_ADJUSTED',
          actor: actor.username,
          target: found.nama,
          detail: `${prev} -> ${found.stok}`,
        });
      }
      return { status: 'SUCCESS' };
    },

    async updatePrice(id, hargaJual) {
      const actor = auth.assertAuthorized(ROLES.ADMIN);
      const db = storage.read();
      const found = db.products.find((p) => String(p.id) === String(id));
      if (found) {
        const prev = found.harga_jual;
        found.harga_jual = Math.max(0, parseFloat(hargaJual) || 0);
        storage.write(db);
        audit.record({
          action: 'PRICE_CHANGED',
          actor: actor.username,
          target: found.nama,
          detail: `${prev} -> ${found.harga_jual}`,
        });
      }
      return { status: 'SUCCESS', message: 'Harga diperbarui!' };
    },
  };
}
