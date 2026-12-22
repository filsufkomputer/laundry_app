import { KILOAN_STAGES } from '../../config/constants.js';

export function createQueueRepository(storage) {
  return {
    list() {
      return storage.read().kiloanQueue || [];
    },

    saveAll(list) {
      const db = storage.read();
      db.kiloanQueue = Array.isArray(list) ? list : [];
      storage.write(db);
      return db.kiloanQueue;
    },

    addItem(item) {
      const db = storage.read();
      const exists = db.kiloanQueue.some((row) => row.no_nota === item.no_nota);
      if (exists) return db.kiloanQueue;
      db.kiloanQueue.unshift(item);
      storage.write(db);
      return db.kiloanQueue;
    },

    advanceStage(id) {
      const db = storage.read();
      const idx = db.kiloanQueue.findIndex((item) => item.id === id);
      if (idx === -1) return { removed: false, nota: null, list: db.kiloanQueue };

      const current = db.kiloanQueue[idx];
      const nota = current.no_nota;

      if (current.tahap === KILOAN_STAGES.PROSES) {
        current.tahap = KILOAN_STAGES.SELESAI;
        storage.write(db);
        return { removed: false, nota, list: db.kiloanQueue };
      }
      if (current.tahap === KILOAN_STAGES.SELESAI) {
        current.tahap = KILOAN_STAGES.DELIVER;
        storage.write(db);
        return { removed: false, nota, list: db.kiloanQueue };
      }

      db.kiloanQueue.splice(idx, 1);
      storage.write(db);
      return { removed: true, nota, list: db.kiloanQueue };
    },
  };
}
