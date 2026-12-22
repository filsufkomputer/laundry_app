export function createMachineRepository(storage) {
  return {
    async listMachines() {
      const db = storage.read();
      const nowMs = Date.now();
      let changed = false;

      db.machines.forEach((m) => {
        if ((m.status === 'AKTIF' || m.status === 'RUNNING') && m.end_time && m.end_time <= nowMs) {
          m.status = 'STANDBY';
          m.sisa_waktu = 0;
          m.end_time = null;
          changed = true;
        }
      });

      if (changed) {
        storage.write(db);
      }
      return db.machines;
    },

    async listLogs() {
      return storage.read().machineLogs || [];
    },

    async appendLog(entry) {
      const db = storage.read();
      db.machineLogs.unshift(entry);
      storage.write(db);
      return db.machineLogs;
    },

    /**
     * Placeholder for external hardware RFID bridge (e.g. ESP8266 over HTTP/WebSocket).
     */
    async getLatestRfid() {
      return { rfid_id: '' };
    },
  };
}
