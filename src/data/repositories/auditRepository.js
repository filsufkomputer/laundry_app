const MAX_AUDIT_LOGS = 500;

export function createAuditRepository(storage) {
  return {
    record({ action, actor, target = '', status = 'SUCCESS', detail = '' }) {
      const db = storage.read();
      if (!Array.isArray(db.auditLogs)) db.auditLogs = [];

      db.auditLogs.unshift({
        id: `AUD-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
        timestamp: new Date().toISOString(),
        action: String(action || 'UNKNOWN'),
        actor: String(actor || 'system'),
        target: String(target || ''),
        status: String(status || 'SUCCESS'),
        detail: String(detail || ''),
      });

      if (db.auditLogs.length > MAX_AUDIT_LOGS) {
        db.auditLogs.length = MAX_AUDIT_LOGS;
      }
      storage.write(db);
    },

    async list(limit = 50) {
      const db = storage.read();
      const logs = Array.isArray(db.auditLogs) ? db.auditLogs : [];
      return logs.slice(0, limit);
    },
  };
}
