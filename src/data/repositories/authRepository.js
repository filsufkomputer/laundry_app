import { ROLES, SECURITY_POLICY, STORAGE_KEYS } from '../../config/constants.js';
import {
  generateSecureId,
  hashPassword,
  isHashedPassword,
  resetSessionSigningKey,
  signSessionPayload,
  validatePasswordStrength,
  validateUsername,
  verifyPassword,
  verifySessionToken,
} from '../../core/security.js';

// Precomputed dummy digest so non-existent usernames still incur PBKDF2 timing cost (anti-enumeration)
const DUMMY_PBKDF2_DIGEST =
  'pbkdf2_sha256$210000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

export function createAuthRepository(storage, audit) {
  // Authoritative in-memory session state (cannot be trivially forged via localStorage strings)
  let activeSession = null;

  function clearLegacyPlainSessions() {
    localStorage.removeItem(STORAGE_KEYS.LEGACY_SESSION_USER);
    localStorage.removeItem(STORAGE_KEYS.LEGACY_SESSION_ROLE);
  }

  async function issueSignedSession(userRecord) {
    const now = Date.now();
    const sessionObj = {
      sub: userRecord.username,
      username: userRecord.username,
      role: userRecord.role,
      mustChangePassword: Boolean(userRecord.mustChangePassword),
      iat: now,
      exp: now + SECURITY_POLICY.SESSION_TTL_MS,
      lastActivity: now,
      jti: generateSecureId(),
    };
    const token = await signSessionPayload(sessionObj);
    sessionStorage.setItem(STORAGE_KEYS.SESSION_TOKEN, token);
    clearLegacyPlainSessions();
    activeSession = sessionObj;
    return { ...activeSession };
  }

  function clearSession(reason = 'LOGOUT') {
    const actor = activeSession?.username || '';
    activeSession = null;
    sessionStorage.removeItem(STORAGE_KEYS.SESSION_TOKEN);
    clearLegacyPlainSessions();
    resetSessionSigningKey();
    if (actor) {
      audit.record({ action: reason, actor });
    }
  }

  function isSessionValidNow(sess) {
    if (!sess) return false;
    const now = Date.now();
    if (now > sess.exp) return false;
    if (now - sess.lastActivity > SECURITY_POLICY.IDLE_TIMEOUT_MS) return false;
    // Cross-check live user existence & role in DB
    const db = storage.read();
    const userRec = db.users.find((u) => u.username === sess.username);
    if (!userRec || userRec.role !== sess.role) return false;
    return true;
  }

  function getSession() {
    if (!activeSession) return null;
    if (!isSessionValidNow(activeSession)) {
      clearSession('SESSION_EXPIRED');
      return null;
    }
    return {
      username: activeSession.username,
      role: activeSession.role,
      mustChangePassword: Boolean(activeSession.mustChangePassword),
      exp: activeSession.exp,
    };
  }

  function assertAuthorized(requiredRole = null) {
    const session = getSession();
    if (!session) {
      throw new Error('Sesi berakhir atau tidak valid. Silakan login kembali.');
    }
    if (requiredRole && session.role !== requiredRole) {
      audit.record({
        action: 'ACCESS_DENIED',
        actor: session.username,
        status: 'DENIED',
        detail: `Membutuhkan role ${requiredRole}`,
      });
      throw new Error('Akses ditolak: Anda tidak memiliki izin untuk tindakan ini.');
    }
    return session;
  }

  return {
    hasUsers() {
      const db = storage.read();
      return Array.isArray(db.users) && db.users.length > 0;
    },

    /**
     * Migrates any legacy plaintext user records to salted PBKDF2-HMAC-SHA256.
     * Weak migrated passwords are flagged with mustChangePassword=true.
     */
    async migrateLegacyPasswords() {
      const db = storage.read();
      let changed = false;

      for (const u of db.users) {
        if (!isHashedPassword(u.passwordHash) && typeof u.password === 'string') {
          const weakCheck = validatePasswordStrength(u.password, u.username);
          u.passwordHash = await hashPassword(u.password);
          u.mustChangePassword = !weakCheck.valid;
          u.createdAt = u.createdAt || new Date().toISOString();
          delete u.password;
          changed = true;
        } else if (typeof u.password !== 'undefined') {
          delete u.password;
          changed = true;
        }
      }

      if (changed) {
        storage.write(db);
        audit.record({
          action: 'PASSWORD_MIGRATION',
          actor: 'system',
          detail: 'Password plaintext legacy dimigrasi ke PBKDF2-HMAC-SHA256.',
        });
      }
      clearLegacyPlainSessions();
    },

    getSession,

    async restoreSession() {
      const token = sessionStorage.getItem(STORAGE_KEYS.SESSION_TOKEN);
      if (!token) {
        activeSession = null;
        return null;
      }
      const verified = await verifySessionToken(token);
      if (!verified || !isSessionValidNow(verified)) {
        clearSession('SESSION_EXPIRED');
        return null;
      }
      activeSession = verified;
      return getSession();
    },

    touchActivity() {
      if (!activeSession) return;
      if (!isSessionValidNow(activeSession)) {
        clearSession('SESSION_EXPIRED');
        return;
      }
      activeSession.lastActivity = Date.now();
    },

    clearSession,
    assertAuthorized,

    /**
     * First-Time Owner Setup (only allowed when zero user accounts exist).
     */
    async setupInitialAdmin({ username, password }) {
      const db = storage.read();
      if (db.users.length > 0) {
        return { status: 'ERROR', message: 'Akun administrator awal sudah pernah dibuat.' };
      }

      const userCheck = validateUsername(username);
      if (!userCheck.valid) return { status: 'ERROR', message: userCheck.message };

      const pwdCheck = validatePasswordStrength(password, userCheck.value);
      if (!pwdCheck.valid) return { status: 'ERROR', message: pwdCheck.message };

      const passwordHash = await hashPassword(password);
      const adminUser = {
        username: userCheck.value,
        passwordHash,
        role: ROLES.ADMIN,
        mustChangePassword: false,
        createdAt: new Date().toISOString(),
      };

      db.users.push(adminUser);
      storage.write(db);

      const session = await issueSignedSession(adminUser);
      audit.record({
        action: 'SETUP_ADMIN',
        actor: adminUser.username,
        detail: 'Inisialisasi akun Administrator pertama.',
      });
      return { status: 'SUCCESS', user: session };
    },

    async login(username, password) {
      await this.migrateLegacyPasswords();

      const cleanUser = String(username || '').trim();
      const db = storage.read();
      const lockMap = db.authLockouts || {};
      const lockKey = cleanUser.toLowerCase();
      const lockInfo = lockMap[lockKey] || { failures: 0, lockedUntil: 0 };
      const now = Date.now();

      if (lockInfo.lockedUntil && now < lockInfo.lockedUntil) {
        const waitSec = Math.ceil((lockInfo.lockedUntil - now) / 1000);
        const mins = Math.floor(waitSec / 60);
        const secs = waitSec % 60;
        audit.record({
          action: 'LOGIN_LOCKED',
          actor: cleanUser || 'anonymous',
          status: 'BLOCKED',
          detail: `Terkunci sisa ${mins}m ${secs}s`,
        });
        return {
          status: 'ERROR',
          locked: true,
          message: `Terlalu banyak percobaan gagal. Coba lagi dalam ${mins} menit ${secs} detik.`,
        };
      }

      const user = db.users.find((u) => u.username === cleanUser);
      const isValid = user
        ? await verifyPassword(password, user.passwordHash)
        : await verifyPassword(password, DUMMY_PBKDF2_DIGEST);

      if (user && isValid) {
        delete lockMap[lockKey];
        db.authLockouts = lockMap;
        storage.write(db);

        const session = await issueSignedSession(user);
        audit.record({
          action: 'LOGIN_SUCCESS',
          actor: user.username,
          detail: `Role: ${user.role}`,
        });
        return { status: 'SUCCESS', user: session };
      }

      // Record failed attempt & enforce progressive lockout
      const nextFailures = (lockInfo.failures || 0) + 1;
      const reachedLimit = nextFailures >= SECURITY_POLICY.MAX_LOGIN_ATTEMPTS;
      lockMap[lockKey] = {
        failures: reachedLimit ? 0 : nextFailures,
        lockedUntil: reachedLimit ? now + SECURITY_POLICY.LOCKOUT_MS : 0,
      };
      db.authLockouts = lockMap;
      storage.write(db);

      audit.record({
        action: reachedLimit ? 'LOGIN_LOCKED' : 'LOGIN_FAILED',
        actor: cleanUser || 'anonymous',
        status: 'FAILED',
        detail: reachedLimit
          ? 'Akun dikunci 5 menit setelah 5x gagal login.'
          : `Gagal ke-${nextFailures} dari ${SECURITY_POLICY.MAX_LOGIN_ATTEMPTS}`,
      });

      if (reachedLimit) {
        return {
          status: 'ERROR',
          locked: true,
          message: 'Terlalu banyak percobaan gagal (5x). Akun dikunci sementara selama 5 menit.',
        };
      }

      // Generic error message prevents username enumeration (OWASP ASVS 2.2)
      return {
        status: 'ERROR',
        message: 'Username atau password salah.',
      };
    },

    async listUsers() {
      assertAuthorized(ROLES.ADMIN);
      const db = storage.read();
      // NEVER expose password hashes to the UI layer
      return db.users.map((u) => ({
        username: u.username,
        role: u.role,
        mustChangePassword: Boolean(u.mustChangePassword),
        createdAt: u.createdAt || null,
      }));
    },

    async addUser({ username, password, role }) {
      const actor = assertAuthorized(ROLES.ADMIN);
      const userCheck = validateUsername(username);
      if (!userCheck.valid) return { status: 'ERROR', message: userCheck.message };

      const pwdCheck = validatePasswordStrength(password, userCheck.value);
      if (!pwdCheck.valid) return { status: 'ERROR', message: pwdCheck.message };

      const db = storage.read();
      if (db.users.some((u) => u.username.toLowerCase() === userCheck.value.toLowerCase())) {
        return { status: 'ERROR', message: 'Username sudah terdaftar!' };
      }

      const safeRole = role === ROLES.ADMIN ? ROLES.ADMIN : ROLES.KASIR;
      const passwordHash = await hashPassword(password);
      db.users.push({
        username: userCheck.value,
        passwordHash,
        role: safeRole,
        mustChangePassword: false,
        createdAt: new Date().toISOString(),
      });
      storage.write(db);

      audit.record({
        action: 'USER_CREATED',
        actor: actor.username,
        target: userCheck.value,
        detail: `Role: ${safeRole}`,
      });
      return { status: 'SUCCESS' };
    },

    async deleteUser(username) {
      const actor = assertAuthorized(ROLES.ADMIN);
      if (username === actor.username) {
        return { status: 'ERROR', message: 'Tidak dapat menghapus akun yang sedang aktif login.' };
      }

      const db = storage.read();
      const target = db.users.find((u) => u.username === username);
      if (!target) return { status: 'ERROR', message: 'User tidak ditemukan.' };

      const adminCount = db.users.filter((u) => u.role === ROLES.ADMIN).length;
      if (target.role === ROLES.ADMIN && adminCount <= 1) {
        return { status: 'ERROR', message: 'Minimal harus tersisa 1 akun Administrator aktif.' };
      }

      db.users = db.users.filter((u) => u.username !== username);
      storage.write(db);

      audit.record({
        action: 'USER_DELETED',
        actor: actor.username,
        target: username,
      });
      return { status: 'SUCCESS' };
    },

    async updatePassword({ username, currentPassword, newPassword, isAdminReset = false }) {
      const actor = assertAuthorized();
      const isSelf = actor.username === username;

      if (!isSelf && actor.role !== ROLES.ADMIN) {
        return { status: 'ERROR', message: 'Akses ditolak: hanya Admin yang dapat mereset password user lain.' };
      }

      const db = storage.read();
      const found = db.users.find((u) => u.username === username);
      if (!found) {
        return { status: 'ERROR', message: 'User tidak ditemukan.' };
      }

      // Require current password verification when changing own password (OWASP ASVS 2.1.6)
      if (isSelf && !isAdminReset) {
        const currentOk = await verifyPassword(currentPassword, found.passwordHash);
        if (!currentOk) {
          audit.record({
            action: 'PASSWORD_CHANGE_FAILED',
            actor: actor.username,
            status: 'FAILED',
            detail: 'Password saat ini salah.',
          });
          return { status: 'ERROR', message: 'Password saat ini tidak sesuai.' };
        }
      }

      const pwdCheck = validatePasswordStrength(newPassword, found.username);
      if (!pwdCheck.valid) {
        return { status: 'ERROR', message: pwdCheck.message };
      }

      found.passwordHash = await hashPassword(newPassword);
      found.mustChangePassword = Boolean(!isSelf && isAdminReset);
      found.passwordUpdatedAt = new Date().toISOString();
      delete found.password;
      storage.write(db);

      // Rotate session signing key on own password change
      if (isSelf) {
        resetSessionSigningKey();
        await issueSignedSession(found);
      }

      audit.record({
        action: isSelf ? 'PASSWORD_CHANGED' : 'PASSWORD_RESET_BY_ADMIN',
        actor: actor.username,
        target: found.username,
      });
      return { status: 'SUCCESS' };
    },
  };
}
