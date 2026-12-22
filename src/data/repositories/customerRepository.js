import { ROLES } from '../../config/constants.js';

export function createCustomerRepository(storage, auth, audit) {
  return {
    async list() {
      auth.assertAuthorized();
      return storage.read().customers;
    },

    async add({ nama, no_wa, alamat }) {
      auth.assertAuthorized();
      const db = storage.read();
      const customer = {
        id: db.counters.customerId++,
        nama,
        no_wa: no_wa || '',
        alamat: alamat || '-',
      };
      db.customers.push(customer);
      storage.write(db);
      return { status: 'SUCCESS', customer };
    },

    async remove(id) {
      const actor = auth.assertAuthorized(ROLES.ADMIN);
      const db = storage.read();
      const found = db.customers.find((c) => String(c.id) === String(id));
      db.customers = db.customers.filter((c) => String(c.id) !== String(id));
      storage.write(db);
      audit.record({ action: 'CUSTOMER_DELETED', actor: actor.username, target: found?.nama || String(id) });
      return { status: 'SUCCESS' };
    },
  };
}
