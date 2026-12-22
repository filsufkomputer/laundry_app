import { ROLES, STORAGE_KEYS } from '../../config/constants.js';
import {
  decryptBackupEnvelope,
  encryptBackupObject,
  isEncryptedBackupEnvelope,
  sanitizeObject,
  validateBackupFileSize,
  validateLogoImageFile,
} from '../../core/security.js';

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function createSettingsRepository(storage, auth, audit) {
  return {
    async getSettings() {
      auth.assertAuthorized();
      return storage.read().settings;
    },

    async saveSettings(partialSettings) {
      const actor = auth.assertAuthorized();
      const db = storage.read();
      const safePatch = sanitizeObject(partialSettings || {});

      // Non-admin cannot modify machine tariffs/durations
      if (actor.role !== ROLES.ADMIN) {
        delete safePatch.hargaWash;
        delete safePatch.hargaDryer;
        delete safePatch.washTime;
        delete safePatch.dryerTime;
      }

      db.settings = { ...db.settings, ...safePatch };
      storage.write(db);
      audit.record({ action: 'SETTINGS_UPDATED', actor: actor.username });
      return { status: 'SUCCESS', settings: db.settings };
    },

    async getLogo() {
      return storage.read().logo || '';
    },

    async saveLogoFile(file) {
      const actor = auth.assertAuthorized();
      const check = await validateLogoImageFile(file);
      if (!check.valid) {
        return { status: 'ERROR', message: check.message };
      }

      const dataUrl = await fileToDataUrl(file);
      const db = storage.read();
      db.logo = dataUrl;
      const res = storage.write(db);
      if (!res.ok) {
        return { status: 'ERROR', message: 'Ukuran logo terlalu besar untuk penyimpanan lokal.' };
      }
      audit.record({ action: 'LOGO_UPDATED', actor: actor.username });
      return { status: 'SUCCESS', message: 'Logo tervalidasi & tersimpan di perangkat!', dataUrl };
    },

    async deleteLogo() {
      const actor = auth.assertAuthorized();
      const db = storage.read();
      db.logo = '';
      storage.write(db);
      localStorage.removeItem(STORAGE_KEYS.LEGACY_LOGO);
      audit.record({ action: 'LOGO_DELETED', actor: actor.username });
      return { status: 'SUCCESS' };
    },

    async listPrinters() {
      auth.assertAuthorized();
      return [{ name: 'Android Print / Bluetooth', port: 'System' }];
    },

    async printReceipt() {
      auth.assertAuthorized();
      window.print();
      return { status: 'SUCCESS', message: 'Dialihkan ke dialog cetak perangkat.' };
    },

    getLastShortNota() {
      return storage.read().meta?.lastShortNota || '';
    },

    saveLastShortNota(cleanNota) {
      const db = storage.read();
      db.meta = db.meta || {};
      db.meta.lastShortNota = cleanNota;
      storage.write(db);
    },

    /**
     * Exports AES-256-GCM encrypted backup protected by admin passphrase.
     */
    async backupDatabase(passphrase) {
      const actor = auth.assertAuthorized(ROLES.ADMIN);
      const snapshot = storage.exportSnapshot();
      const envelope = await encryptBackupObject(snapshot, passphrase);
      audit.record({ action: 'DB_BACKUP_ENCRYPTED', actor: actor.username });
      return new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
    },

    /**
     * Inspects backup file to determine if encrypted (AES-256-GCM) or legacy plaintext JSON.
     */
    async inspectBackupFile(file) {
      auth.assertAuthorized(ROLES.ADMIN);
      const sizeCheck = validateBackupFileSize(file);
      if (!sizeCheck.valid) return { valid: false, message: sizeCheck.message };
      try {
        const parsed = JSON.parse(await file.text());
        return {
          valid: true,
          encrypted: isEncryptedBackupEnvelope(parsed),
          parsed,
        };
      } catch {
        return { valid: false, message: 'Format file backup tidak valid (harus .json).' };
      }
    },

    async restoreDatabasePayload({ parsed, encrypted, passphrase }) {
      const actor = auth.assertAuthorized(ROLES.ADMIN);
      try {
        const snapshot = encrypted
          ? await decryptBackupEnvelope(parsed, passphrase)
          : sanitizeObject(parsed);

        storage.importSnapshot(snapshot);
        await auth.migrateLegacyPasswords();
        audit.record({
          action: 'DB_RESTORED',
          actor: actor.username,
          detail: encrypted ? 'AES-256-GCM encrypted backup' : 'Legacy JSON backup',
        });
        return { status: 'SUCCESS', message: 'Database berhasil dipulihkan & diverifikasi!' };
      } catch (err) {
        audit.record({
          action: 'DB_RESTORE_FAILED',
          actor: actor.username,
          status: 'FAILED',
          detail: err.message || 'Gagal dekripsi/validasi backup.',
        });
        return { status: 'ERROR', message: err.message || 'Gagal memulihkan database.' };
      }
    },
  };
}
