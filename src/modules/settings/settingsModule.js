import { DEFAULT_SETTINGS, EVENTS, ROLES } from '../../config/constants.js';
import { apiClient } from '../../data/apiClient.js';
import { byId, escapeHtml } from '../../core/dom.js';
import { customConfirm, customPasswordPrompt, showToast } from '../../core/dialogs.js';
import { eventBus } from '../../core/events.js';
import { getTodayStr } from '../../core/formatters.js';
import { refreshLogoUI, runTestPrintThermal } from '../../services/receiptService.js';

export async function loadPrinterList(selectedPrinterName) {
  const selectEl = byId('setPrinterName');
  if (!selectEl) return;

  selectEl.innerHTML = '<option value="">-- Memuat daftar printer... --</option>';
  const settings = await apiClient.settings.getSettings();
  const savedPrinter = selectedPrinterName !== undefined ? selectedPrinterName : settings.printerName || '';

  try {
    const printers = await apiClient.settings.listPrinters();
    let foundSaved = false;
    const opts = ['<option value="">-- Pilih Printer (Default Browser Dialog) --</option>'];

    (printers || []).forEach((p) => {
      const isSelected = p.name === savedPrinter;
      if (isSelected) foundSaved = true;
      opts.push(
        `<option value="${escapeHtml(p.name)}" ${isSelected ? 'selected' : ''}>${escapeHtml(p.name)} (${escapeHtml(p.port || 'Port')})</option>`,
      );
    });

    if (savedPrinter && !foundSaved) {
      opts.push(
        `<option value="${escapeHtml(savedPrinter)}" selected>${escapeHtml(savedPrinter)} (Tersimpan di DB)</option>`,
      );
    }
    selectEl.innerHTML = opts.join('');
  } catch {
    selectEl.innerHTML = `<option value="">-- Pilih Printer (Default Browser Dialog) --</option>${
      savedPrinter ? `<option value="${escapeHtml(savedPrinter)}" selected>${escapeHtml(savedPrinter)}</option>` : ''
    }`;
  }
}

export async function loadSettingsForm() {
  const settings = await apiClient.settings.getSettings();

  byId('setNamaToko').value = settings.laundryNama || DEFAULT_SETTINGS.laundryNama;
  byId('setAlamatToko').value = settings.laundryAlamat || DEFAULT_SETTINGS.laundryAlamat;
  byId('setTelpToko').value = settings.laundryTelp || DEFAULT_SETTINGS.laundryTelp;
  byId('setStrukFooter').value = settings.strukFooter || DEFAULT_SETTINGS.strukFooter;
  byId('setPrinterType').value = settings.printerType || DEFAULT_SETTINGS.printerType;
  byId('setPrinterWidth').value = settings.printerWidth || DEFAULT_SETTINGS.printerWidth;
  byId('setRfidReader').value = settings.rfidReader || DEFAULT_SETTINGS.rfidReader;
  byId('setHargaWash').value = settings.hargaWash || DEFAULT_SETTINGS.hargaWash;
  byId('setHargaDryer').value = settings.hargaDryer || DEFAULT_SETTINGS.hargaDryer;
  byId('setWashTime').value = settings.washTime || DEFAULT_SETTINGS.washTime;
  byId('setDryerTime').value = settings.dryerTime || DEFAULT_SETTINGS.dryerTime;

  await loadPrinterList(settings.printerName || '');
}

export async function loadSecurityAuditLogs() {
  const container = byId('listSecurityAuditLogs');
  const session = apiClient.auth.getSession();
  if (!container || session?.role !== ROLES.ADMIN) return;

  try {
    const logs = await apiClient.audit.list(30);
    if (!logs || logs.length === 0) {
      container.innerHTML =
        '<div class="atelier-card-muted p-4 text-center text-xs text-[#7B8E91]">Belum ada catatan aktivitas keamanan.</div>';
      return;
    }

    container.innerHTML = logs
      .map((entry) => {
        const isDanger = entry.status === 'FAILED' || entry.status === 'BLOCKED' || entry.status === 'DENIED';
        const pillCls = isDanger
          ? 'bg-[#FDECEB] text-[#C83E31]'
          : 'bg-[#E3F5F4] text-[#0B7D79]';
        const timeText = String(entry.timestamp || '').replace('T', ' ').substring(0, 19);

        return `<div class="p-3 rounded-xl bg-[#FAF9F6] border border-[#E6E1D6] space-y-1">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <span class="font-mono text-xs font-bold px-2 py-0.5 rounded-lg ${pillCls}">${escapeHtml(entry.action)}</span>
            <span class="font-mono text-xs text-[#7B8E91]">${escapeHtml(timeText)}</span>
          </div>
          <div class="text-xs text-[#0D2B2F]">
            <strong>${escapeHtml(entry.actor)}</strong>${entry.target ? ` → ${escapeHtml(entry.target)}` : ''}${entry.detail ? ` • <span class="text-[#4E6366]">${escapeHtml(entry.detail)}</span>` : ''}
          </div>
        </div>`;
      })
      .join('');
  } catch {
    container.innerHTML =
      '<div class="atelier-card-muted p-4 text-center text-xs text-[#C83E31]">Tidak memiliki izin memuat log audit.</div>';
  }
}

async function handleSaveSettingsSubmit(e) {
  e.preventDefault();
  const payload = {
    laundryNama: byId('setNamaToko').value,
    laundryAlamat: byId('setAlamatToko').value,
    laundryTelp: byId('setTelpToko').value,
    strukFooter: byId('setStrukFooter').value,
    printerName: byId('setPrinterName').value,
    printerType: byId('setPrinterType').value,
    printerWidth: byId('setPrinterWidth').value,
    rfidReader: byId('setRfidReader').value,
    hargaWash: byId('setHargaWash').value,
    hargaDryer: byId('setHargaDryer').value,
    washTime: byId('setWashTime').value,
    dryerTime: byId('setDryerTime').value,
  };

  await apiClient.settings.saveSettings(payload);
  showToast('Pengaturan & Pilihan Printer Berhasil Disimpan!', 'success');
  eventBus.emit(EVENTS.SETTINGS_CHANGED, payload);
  loadSecurityAuditLogs();
}

async function handleUploadLogo(e) {
  const file = e.target.files?.[0];
  if (!file) return;

  const res = await apiClient.settings.saveLogoFile(file);
  if (res.status === 'SUCCESS') {
    showToast(res.message || 'Logo berhasil disimpan!', 'success');
    await refreshLogoUI();
  } else {
    showToast(res.message || 'Gagal menyimpan logo.', 'error');
    e.target.value = '';
  }
}

function handleDeleteLogo() {
  customConfirm('Hapus logo toko dan kembali ke ikon bawaan?', async () => {
    await apiClient.settings.deleteLogo();
    const inp = byId('inputLogoToko');
    if (inp) inp.value = '';
    await refreshLogoUI();
    showToast('Logo berhasil dihapus.', 'success');
  });
}

function handleBackupDatabase() {
  customPasswordPrompt(
    'Enkripsi Backup (AES-256-GCM)',
    'Masukkan passphrase enkripsi (min. 8 karakter: huruf besar, huruf kecil, dan angka). Simpan passphrase ini untuk proses Restore.',
    async (passphrase) => {
      if (!passphrase) return;
      try {
        const blob = await apiClient.settings.backupDatabase(passphrase);
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `laundry_backup_encrypted_${getTodayStr()}.enc.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => window.URL.revokeObjectURL(url), 250);
        showToast('Backup terenkripsi AES-256-GCM berhasil diunduh.', 'success');
        loadSecurityAuditLogs();
      } catch (err) {
        showToast(err.message || 'Gagal membuat backup terenkripsi.', 'error');
      }
    },
  );
}

async function handleRestoreDatabase(e) {
  const file = e.target.files?.[0];
  if (!file) return;

  const inspected = await apiClient.settings.inspectBackupFile(file);
  if (!inspected.valid) {
    showToast(inspected.message, 'error');
    e.target.value = '';
    return;
  }

  const executeRestore = async (passphrase = '') => {
    const res = await apiClient.settings.restoreDatabasePayload({
      parsed: inspected.parsed,
      encrypted: inspected.encrypted,
      passphrase,
    });
    if (res.status === 'SUCCESS') {
      showToast(res.message || 'Database berhasil dipulihkan!', 'success');
      setTimeout(() => window.location.reload(), 600);
    } else {
      showToast(res.message || 'Gagal memulihkan database.', 'error');
      e.target.value = '';
      loadSecurityAuditLogs();
    }
  };

  if (inspected.encrypted) {
    customPasswordPrompt(
      'Dekripsi Backup (AES-256-GCM)',
      'File backup terenkripsi terdeteksi. Masukkan passphrase enkripsi untuk memulihkan dan menimpa database saat ini:',
      (passphrase) => executeRestore(passphrase),
      () => {
        e.target.value = '';
      },
    );
  } else {
    customConfirm(
      'PERINGATAN: File ini adalah backup JSON lama (tidak terenkripsi). Password plaintext akan otomatis di-hash ulang ke PBKDF2-SHA256. Lanjutkan menimpa database?',
      () => executeRestore(''),
      () => {
        e.target.value = '';
      },
    );
  }
}

export function initSettingsModule() {
  byId('formPengaturanToko')?.addEventListener('submit', handleSaveSettingsSubmit);
  byId('inputLogoToko')?.addEventListener('change', handleUploadLogo);
  byId('btnHapusLogo')?.addEventListener('click', handleDeleteLogo);
  byId('btnScanPrinter')?.addEventListener('click', () => loadPrinterList());
  byId('btnTestPrint')?.addEventListener('click', () => {
    runTestPrintThermal(byId('setPrinterName')?.value, byId('setPrinterWidth')?.value || '58');
  });
  byId('btnBackupDb')?.addEventListener('click', handleBackupDatabase);
  byId('restoreFile')?.addEventListener('change', handleRestoreDatabase);
  byId('btnRefreshAuditLog')?.addEventListener('click', async () => {
    await loadSecurityAuditLogs();
    showToast('Log audit keamanan diperbarui.', 'success');
  });
}
