import { EVENTS } from '../../config/constants.js';
import { apiClient } from '../../data/apiClient.js';
import { appState } from '../../core/state.js';
import { byId, restoreFocus } from '../../core/dom.js';
import { customConfirm, showToast } from '../../core/dialogs.js';
import { eventBus } from '../../core/events.js';
import { formatRp } from '../../core/formatters.js';
import { ensureXlsxLoaded } from '../../services/excelService.js';

export async function checkTapMember() {
  const rfidId = byId('topupRfid')?.value.trim() || '';
  if (!rfidId) {
    showToast('Masukkan ID Tap!', 'warn');
    return;
  }

  try {
    const data = await apiClient.members.checkByRfid(rfidId);
    if (data.status === 'REGISTERED') {
      byId('topupNama').value = data.member.nama_member;
      appState.currentMemberSaldo = Number(data.member.saldo) || 0;
      byId('topupSaldoCurrent').value = formatRp(appState.currentMemberSaldo);
      byId('topupJumlah').value = '';
      byId('topupSaldoTotal').value = formatRp(appState.currentMemberSaldo);
      byId('modalFormTopup')?.classList.remove('hidden');
      restoreFocus('#topupJumlah');
    } else {
      byId('regRfidId').value = rfidId;
      byId('modalDaftarMember')?.classList.remove('hidden');
      restoreFocus('#regNama');
    }
  } catch (err) {
    showToast(`Gagal mengecek kartu: ${err.message}`, 'error');
  }
}

function updateTopupTotalPreview() {
  const nominal = parseFloat(byId('topupJumlah')?.value || 0) || 0;
  const total = appState.currentMemberSaldo + nominal;
  if (byId('topupSaldoTotal')) {
    byId('topupSaldoTotal').value = formatRp(total);
  }
}

async function handleRegisterMemberSubmit(e) {
  e.preventDefault();
  const regWa = byId('regWa')?.value.trim() || '';
  if (regWa) {
    const existCust = appState.customers.find((c) => c.no_wa && c.no_wa.trim() === regWa);
    if (existCust) {
      showToast(
        `Nomor WhatsApp "${regWa}" sudah terdaftar atas nama pelanggan "${existCust.nama}".`,
        'warn',
      );
      return;
    }
  }

  const session = apiClient.auth.getSession();
  const res = await apiClient.members.registerAndTopup({
    rfid_id: byId('regRfidId').value,
    nama_member: byId('regNama').value,
    no_wa: regWa,
    jumlah: parseFloat(byId('regNominal').value),
    tanggal: byId('regTanggal').value,
    user: session?.username || 'Admin',
  });

  if (res.status === 'ERROR') {
    showToast(`Gagal: ${res.message}`, 'error');
    return;
  }

  showToast(res.message || 'Pendaftaran Berhasil!', 'success');
  byId('modalDaftarMember')?.classList.add('hidden');
  byId('formDaftarMember')?.reset();
  byId('formCekTap')?.reset();
  appState.lastProcessedRfid = '';
  eventBus.emit(EVENTS.MEMBER_CHANGED);
  eventBus.emit(EVENTS.TOPUP_CHANGED);
  restoreFocus('#topupRfid');
}

async function handleTopupSubmit(e) {
  e.preventDefault();
  const session = apiClient.auth.getSession();
  const res = await apiClient.members.topup({
    rfid_id: byId('topupRfid').value,
    nama_member: byId('topupNama').value,
    jumlah: parseFloat(byId('topupJumlah').value),
    tanggal: byId('topupTanggalTopup').value,
    user: session?.username || 'Admin',
  });

  if (res.status === 'ERROR') {
    showToast(`Gagal: ${res.message}`, 'error');
    return;
  }

  showToast(res.message || 'Top Up Berhasil!', 'success');
  byId('modalFormTopup')?.classList.add('hidden');
  byId('formCekTap')?.reset();
  appState.lastProcessedRfid = '';
  eventBus.emit(EVENTS.MEMBER_CHANGED);
  eventBus.emit(EVENTS.TOPUP_CHANGED);
  restoreFocus('#topupRfid');
}

async function handleImportMemberExcel() {
  const fileInput = byId('fileExcelMember');
  const file = fileInput?.files?.[0];
  if (!file) {
    showToast('Pilih file Excel terlebih dahulu!', 'warn');
    return;
  }

  try {
    const XLSXLib = await ensureXlsxLoaded();
    const buffer = await file.arrayBuffer();
    const workbook = XLSXLib.read(new Uint8Array(buffer), { type: 'array' });
    const worksheet = workbook.Sheets[workbook.SheetNames[0]];
    const jsonRows = XLSXLib.utils.sheet_to_json(worksheet);

    if (!jsonRows || jsonRows.length === 0) {
      showToast('File Excel kosong atau format tidak valid!', 'error');
      return;
    }

    const rawMembers = jsonRows
      .map((row) => ({
        rfid_id: String(row.rfid_id || row.RFID || row['ID Tap'] || row.rfid || '').trim(),
        nama_member: String(row.nama_member || row.Nama || row['Nama Member'] || '').trim(),
        no_wa: String(row.no_wa || row['No WA'] || row['No. WA'] || row.Telepon || '').trim(),
        saldo: parseFloat(row.saldo || row.Saldo || 0) || 0,
      }))
      .filter((m) => m.rfid_id && m.nama_member);

    if (rawMembers.length === 0) {
      showToast('Tidak ada data member valid yang ditemukan.', 'warn');
      return;
    }

    const existingMembers = await apiClient.members.list();
    const existingMap = {};
    (existingMembers || []).forEach((em) => {
      existingMap[em.rfid_id] = em;
    });

    const finalMembersToImport = [];

    const stepCheckOverwrite = async (idx) => {
      if (idx >= rawMembers.length) {
        if (finalMembersToImport.length === 0) {
          showToast('Tidak ada data member yang diimport.', 'warn');
          return;
        }
        const result = await apiClient.members.importBulk(finalMembersToImport);
        showToast(result.message || 'Import data member berhasil!', 'success');
        fileInput.value = '';
        eventBus.emit(EVENTS.MEMBER_CHANGED);
        eventBus.emit(EVENTS.TOPUP_CHANGED);
        restoreFocus('#topupRfid');
        return;
      }

      const m = rawMembers[idx];
      if (existingMap[m.rfid_id]) {
        customConfirm(
          `Rfid_id ${m.rfid_id} sudah terdaftar apakah perlu di overwrite?`,
          () => {
            finalMembersToImport.push(m);
            stepCheckOverwrite(idx + 1);
          },
          () => stepCheckOverwrite(idx + 1),
        );
      } else {
        finalMembersToImport.push(m);
        stepCheckOverwrite(idx + 1);
      }
    };

    stepCheckOverwrite(0);
  } catch (err) {
    showToast(`Gagal mengimport file Excel: ${err.message}`, 'error');
  }
}

export function initTopupModule() {
  byId('formCekTap')?.addEventListener('submit', (e) => {
    e.preventDefault();
    checkTapMember();
  });

  byId('formDaftarMember')?.addEventListener('submit', handleRegisterMemberSubmit);
  byId('btnBatalDaftarMember')?.addEventListener('click', () => {
    byId('modalDaftarMember')?.classList.add('hidden');
    restoreFocus('#topupRfid');
  });

  byId('formTopupMember')?.addEventListener('submit', handleTopupSubmit);
  byId('topupJumlah')?.addEventListener('input', updateTopupTotalPreview);
  byId('btnTutupTopup')?.addEventListener('click', () => {
    byId('modalFormTopup')?.classList.add('hidden');
    restoreFocus('#topupRfid');
  });

  byId('btnImportMember')?.addEventListener('click', handleImportMemberExcel);
}
