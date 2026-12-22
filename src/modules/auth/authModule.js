import { EVENTS, ROLES } from '../../config/constants.js';
import { apiClient } from '../../data/apiClient.js';
import { byId, qsa, restoreFocus } from '../../core/dom.js';
import { showToast } from '../../core/dialogs.js';
import { eventBus } from '../../core/events.js';
import { ICONS } from '../../core/icons.js';
import { validatePasswordStrength } from '../../core/security.js';
import { closeAccountSheet } from '../navigation/navigationModule.js';

let idleCheckTimer = null;
let forcedPasswordChange = false;

export function applyRoleAccess(role) {
  qsa('.admin-only').forEach((el) => {
    el.classList.toggle('hidden', role !== ROLES.ADMIN);
  });
}

function showBoxError(boxId, message) {
  const box = byId(boxId);
  if (!box) return;
  if (!message) {
    box.classList.add('hidden');
    box.innerText = '';
    return;
  }
  box.innerText = message;
  box.classList.remove('hidden');
}

function startIdleMonitor() {
  stopIdleMonitor();
  idleCheckTimer = setInterval(() => {
    const sess = apiClient.auth.getSession();
    if (!sess) {
      stopIdleMonitor();
      showToast('Sesi berakhir karena tidak aktif. Silakan login kembali.', 'warn');
      checkSession();
    }
  }, 30000);
}

function stopIdleMonitor() {
  if (idleCheckTimer) {
    clearInterval(idleCheckTimer);
    idleCheckTimer = null;
  }
}

function renderAuthScreenMode() {
  const hasUsers = apiClient.auth.hasUsers();
  byId('setupAdminCard')?.classList.toggle('hidden', hasUsers);
  byId('loginCard')?.classList.toggle('hidden', !hasUsers);
  restoreFocus(hasUsers ? '#loginUser' : '#setupAdminUser');
}

export async function checkSession() {
  try {
    await apiClient.auth.migrateLegacyPasswords();
  } catch (err) {
    showBoxError('loginErrorBox', err.message);
  }

  let session = apiClient.auth.getSession();
  if (!session) {
    session = await apiClient.auth.restoreSession();
  }

  const overlay = byId('loginOverlay');
  const appWrapper = byId('authenticatedShell');

  if (session) {
    showBoxError('loginErrorBox', '');
    showBoxError('setupErrorBox', '');
    overlay?.classList.add('hidden');
    appWrapper?.classList.remove('hidden');

    const initial = String(session.username || 'U').charAt(0).toUpperCase();
    const roleLabel = session.role === ROLES.ADMIN ? 'Administrator' : 'Kasir';

    if (byId('userAvatarInitial')) byId('userAvatarInitial').innerText = initial;
    if (byId('userDisplay')) byId('userDisplay').innerText = session.username;
    if (byId('accountSheetName')) byId('accountSheetName').innerText = session.username;
    if (byId('accountSheetRole')) byId('accountSheetRole').innerText = roleLabel;

    applyRoleAccess(session.role);
    startIdleMonitor();
    eventBus.emit(EVENTS.AUTH_LOGIN, session);

    if (session.mustChangePassword) {
      openChangePasswordModal(true);
    }
    return true;
  }

  stopIdleMonitor();
  overlay?.classList.remove('hidden');
  appWrapper?.classList.add('hidden');
  closeAccountSheet();
  renderAuthScreenMode();
  eventBus.emit(EVENTS.AUTH_LOGOUT);
  return false;
}

async function handleSetupInitialAdmin(e) {
  e.preventDefault();
  const username = byId('setupAdminUser')?.value.trim() || '';
  const password = byId('setupAdminPass')?.value || '';
  const confirmPass = byId('setupAdminPassConfirm')?.value || '';
  const btn = byId('btnSetupAdminSubmit');

  if (password !== confirmPass) {
    showBoxError('setupErrorBox', 'Konfirmasi password tidak sama.');
    return;
  }

  if (btn) btn.disabled = true;
  try {
    const res = await apiClient.auth.setupInitialAdmin({ username, password });
    if (res.status === 'SUCCESS') {
      showBoxError('setupErrorBox', '');
      byId('formSetupAdmin')?.reset();
      showToast('Akun Administrator berhasil dibuat & terenkripsi PBKDF2-SHA256.', 'success');
      await checkSession();
    } else {
      showBoxError('setupErrorBox', res.message || 'Gagal membuat akun Administrator.');
    }
  } catch (err) {
    showBoxError('setupErrorBox', err.message || 'Web Crypto API tidak tersedia.');
  } finally {
    if (btn) btn.disabled = false;
  }
}

function updateSetupPasswordStrength() {
  const pass = byId('setupAdminPass')?.value || '';
  const user = byId('setupAdminUser')?.value || '';
  const label = byId('setupPassStrength');
  if (!label) return;
  if (!pass) {
    label.innerText = 'Minimal 8 karakter (huruf besar, huruf kecil, dan angka).';
    label.className = 'text-xs text-[#7B8E91] mt-1';
    return;
  }
  const check = validatePasswordStrength(pass, user);
  label.innerText = check.message;
  label.className = check.valid
    ? 'text-xs font-bold text-[#0B7D79] mt-1'
    : 'text-xs font-semibold text-[#C83E31] mt-1';
}

async function handleLogin(e) {
  if (e) e.preventDefault();
  const userEl = byId('loginUser');
  const passEl = byId('loginPass');
  const btn = byId('btnLoginSubmit');
  const username = userEl?.value.trim() || '';
  const password = passEl?.value || '';

  if (!username || !password) {
    showBoxError('loginErrorBox', 'Username dan password wajib diisi.');
    return;
  }

  if (btn) btn.disabled = true;
  try {
    const data = await apiClient.auth.login(username, password);
    if (data.status === 'SUCCESS') {
      showBoxError('loginErrorBox', '');
      if (userEl) userEl.value = '';
      if (passEl) passEl.value = '';
      await checkSession();
    } else {
      showBoxError('loginErrorBox', data.message || 'Username atau password salah.');
    }
  } catch (err) {
    showBoxError('loginErrorBox', err.message || 'Gagal memverifikasi akun.');
  } finally {
    if (btn) btn.disabled = false;
  }
}

function handleLogout() {
  closeAccountSheet();
  apiClient.auth.clearSession('LOGOUT');
  checkSession();
}

export function openChangePasswordModal(isForced = false) {
  closeAccountSheet();
  const session = apiClient.auth.getSession();
  if (!session) {
    showToast('Silakan login terlebih dahulu!', 'warn');
    return;
  }
  forcedPasswordChange = Boolean(isForced);
  byId('gantiPassUsername').value = session.username;
  byId('inputPasswordLama').value = '';
  byId('inputPasswordBaru').value = '';
  byId('inputKonfirmasiPassword').value = '';
  byId('forcePassBanner')?.classList.toggle('hidden', !forcedPasswordChange);
  byId('btnBatalGantiPassword')?.classList.toggle('hidden', forcedPasswordChange);
  byId('modalGantiPassword')?.classList.remove('hidden');
  restoreFocus('#inputPasswordLama');
}

function closeChangePasswordModal() {
  if (forcedPasswordChange) {
    showToast('Wajib memperbarui password lemah terlebih dahulu demi keamanan.', 'warn');
    return;
  }
  byId('modalGantiPassword')?.classList.add('hidden');
  restoreFocus();
}

async function handleChangePasswordSubmit(e) {
  e.preventDefault();
  const session = apiClient.auth.getSession();
  const passLama = byId('inputPasswordLama')?.value || '';
  const passBaru = byId('inputPasswordBaru')?.value || '';
  const passKonfirm = byId('inputKonfirmasiPassword')?.value || '';

  if (!session) {
    showToast('Sesi user tidak ditemukan!', 'error');
    return;
  }
  if (!passLama) {
    showToast('Password saat ini wajib diisi!', 'error');
    return;
  }
  if (passBaru !== passKonfirm) {
    showToast('Konfirmasi password baru tidak sama!', 'error');
    return;
  }

  const data = await apiClient.auth.updatePassword({
    username: session.username,
    currentPassword: passLama,
    newPassword: passBaru,
    isAdminReset: false,
  });

  if (data.status === 'SUCCESS') {
    forcedPasswordChange = false;
    showToast(`Password akun "${session.username}" diperbarui & sesi dirotasi!`, 'success');
    byId('modalGantiPassword')?.classList.add('hidden');
    eventBus.emit(EVENTS.USER_CHANGED);
  } else {
    showToast(data.message || 'Gagal mengganti password.', 'error');
  }
}

export function initAuthModule() {
  byId('formSetupAdmin')?.addEventListener('submit', handleSetupInitialAdmin);
  byId('setupAdminPass')?.addEventListener('input', updateSetupPasswordStrength);
  byId('setupAdminUser')?.addEventListener('input', updateSetupPasswordStrength);

  byId('formLogin')?.addEventListener('submit', handleLogin);
  byId('loginUser')?.addEventListener('input', () => showBoxError('loginErrorBox', ''));
  byId('loginPass')?.addEventListener('input', () => showBoxError('loginErrorBox', ''));

  byId('btnToggleLoginPass')?.addEventListener('click', () => {
    const passEl = byId('loginPass');
    const btn = byId('btnToggleLoginPass');
    if (!passEl || !btn) return;
    const isPassword = passEl.type === 'password';
    passEl.type = isPassword ? 'text' : 'password';
    btn.innerHTML = isPassword ? ICONS.eyeOff('w-5 h-5') : ICONS.eye('w-5 h-5');
    btn.setAttribute('aria-label', isPassword ? 'Sembunyikan password' : 'Tampilkan password');
  });

  qsa('[data-action="logout"]').forEach((btn) => {
    btn.addEventListener('click', handleLogout);
  });

  qsa('[data-action="open-change-password"]').forEach((btn) => {
    btn.addEventListener('click', () => openChangePasswordModal(false));
  });

  byId('formGantiPassword')?.addEventListener('submit', handleChangePasswordSubmit);
  byId('btnBatalGantiPassword')?.addEventListener('click', closeChangePasswordModal);

  // Track user interaction for idle auto-lock (OWASP MASVS-AUTH)
  ['click', 'keydown', 'touchstart'].forEach((evt) => {
    document.addEventListener(evt, () => apiClient.auth.touchActivity(), { passive: true });
  });
}
