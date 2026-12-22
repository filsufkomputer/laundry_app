import { ROLES } from '../../config/constants.js';
import { formatRp, getTodayStr } from '../../core/formatters.js';

export function createMemberRepository(storage, auth, audit) {
  return {
    async list() {
      auth.assertAuthorized();
      return storage.read().members;
    },

    async checkByRfid(rfidId) {
      auth.assertAuthorized();
      const db = storage.read();
      const member = db.members.find((m) => m.rfid_id === rfidId);
      if (member) {
        return { status: 'REGISTERED', member };
      }
      return { status: 'UNREGISTERED' };
    },

    async registerAndTopup({ rfid_id, nama_member, no_wa, jumlah, tanggal }) {
      const actor = auth.assertAuthorized();
      const db = storage.read();
      const nominal = Math.max(0, parseFloat(jumlah) || 0);
      db.members.push({
        rfid_id,
        nama_member,
        no_wa: no_wa || '',
        saldo: nominal,
      });
      db.topups.push({
        id: db.counters.topupId++,
        rfid_id,
        nama_member,
        jumlah: nominal,
        tanggal: tanggal || getTodayStr(),
        user: actor.username,
      });
      storage.write(db);
      return { status: 'SUCCESS', message: 'Member terdaftar & saldo diisi!' };
    },

    async topup({ rfid_id, jumlah, tanggal }) {
      const actor = auth.assertAuthorized();
      const db = storage.read();
      const member = db.members.find((m) => m.rfid_id === rfid_id);
      if (!member) {
        return { status: 'ERROR', message: 'Member tidak ditemukan.' };
      }
      const nominal = Math.max(0, parseFloat(jumlah) || 0);
      member.saldo = Math.round(((Number(member.saldo) || 0) + nominal) * 100) / 100;
      db.topups.push({
        id: db.counters.topupId++,
        rfid_id: member.rfid_id,
        nama_member: member.nama_member,
        jumlah: nominal,
        tanggal: tanggal || getTodayStr(),
        user: actor.username,
      });
      storage.write(db);
      return { status: 'SUCCESS', message: 'Top up berhasil!' };
    },

    async importBulk(members) {
      const actor = auth.assertAuthorized(ROLES.ADMIN);
      const db = storage.read();
      const list = Array.isArray(members) ? members : [];
      list.forEach((item) => {
        const idx = db.members.findIndex((m) => m.rfid_id === item.rfid_id);
        if (idx >= 0) db.members[idx] = item;
        else db.members.push(item);
      });
      storage.write(db);
      audit.record({ action: 'MEMBERS_IMPORTED', actor: actor.username, detail: `${list.length} data` });
      return { status: 'SUCCESS', message: `${list.length} data member berhasil diimport!` };
    },

    async removeMember(rfidId) {
      const actor = auth.assertAuthorized(ROLES.ADMIN);
      const db = storage.read();
      db.members = db.members.filter((m) => m.rfid_id !== rfidId);
      storage.write(db);
      audit.record({ action: 'MEMBER_DELETED', actor: actor.username, target: rfidId });
      return { status: 'SUCCESS' };
    },

    /**
     * Atomically deletes a top-up record AND rolls back the member's wallet balance.
     * Prevents negative balance if member has already spent part of the top-up.
     */
    async removeTopup(id) {
      const actor = auth.assertAuthorized(ROLES.ADMIN);
      const db = storage.read();
      const found = db.topups.find((t) => String(t.id) === String(id));
      if (!found) {
        return { status: 'ERROR', message: 'Riwayat top-up tidak ditemukan.' };
      }

      const nominal = Number(found.jumlah) || 0;
      const member = db.members.find((m) => m.rfid_id === found.rfid_id);
      let rollbackNote = 'member sudah dihapus';

      if (member) {
        const currentSaldo = Number(member.saldo) || 0;
        if (currentSaldo < nominal) {
          return {
            status: 'ERROR',
            message: `Tidak dapat menghapus: saldo ${member.nama_member} saat ini (${formatRp(currentSaldo)}) kurang dari nominal top-up (${formatRp(nominal)}) karena sebagian saldo sudah terpakai.`,
          };
        }
        member.saldo = Math.round((currentSaldo - nominal) * 100) / 100;
        rollbackNote = `saldo ${member.nama_member}: ${formatRp(currentSaldo)} -> ${formatRp(member.saldo)}`;
      }

      db.topups = db.topups.filter((t) => String(t.id) !== String(id));
      storage.write(db);

      audit.record({
        action: 'TOPUP_DELETED',
        actor: actor.username,
        target: `TOPUP-${id}`,
        detail: `Rollback ${rollbackNote}`,
      });
      return { status: 'SUCCESS', message: 'Riwayat top-up dihapus & saldo member otomatis dikurangi.' };
    },

    async listTopupsByDate(tanggal) {
      auth.assertAuthorized();
      const targetDate = tanggal || getTodayStr();
      return storage.read().topups.filter((t) => t.tanggal === targetDate);
    },

    async listAllTopups() {
      auth.assertAuthorized();
      return storage.read().topups || [];
    },
  };
}
