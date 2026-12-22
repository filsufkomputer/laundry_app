import { apiClient } from '../../data/apiClient.js';
import { appState } from '../../core/state.js';
import { byId, escapeHtml } from '../../core/dom.js';
import { showToast } from '../../core/dialogs.js';
import { getTodayStr } from '../../core/formatters.js';
import { ICONS } from '../../core/icons.js';
import { exportMachineUsageExcel, normalizeMachineLog } from '../../services/excelService.js';

export function updateMachineLogStatusLabel() {
  const lbl = byId('lblStatusLogMesin');
  if (!lbl) return;
  const tgl = byId('mesinLapTanggal')?.value || getTodayStr();
  const countTgl = (appState.machineLogs || []).filter((x) => x.tanggal === tgl).length;
  lbl.innerText = `Total log tersimpan: ${(appState.machineLogs || []).length} | Tanggal ${tgl}: ${countTgl} tap`;
}

export async function loadAllMachineLogs() {
  const rawLogs = await apiClient.machines.listLogs();
  const todayStr = getTodayStr();
  appState.machineLogs = (rawLogs || []).map((item) => normalizeMachineLog(item, todayStr));
  updateMachineLogStatusLabel();
  return appState.machineLogs;
}

export async function recordRfidTapLog(rfidId) {
  if (!rfidId) return;
  const session = apiClient.auth.getSession();
  const todayStr = getTodayStr();
  const entry = normalizeMachineLog(
    {
      tanggal: todayStr,
      waktu: new Date().toTimeString().substring(0, 8),
      nama_mesin: 'Tap Mesin RFID',
      tipe: 'RFID Tap',
      rfid_id: rfidId,
      nama_member: '-',
      durasi: '-',
      tarif: 0,
      user: session?.username || 'RFID',
    },
    todayStr,
  );
  const updated = await apiClient.machines.appendLog(entry);
  appState.machineLogs = updated.map((item) => normalizeMachineLog(item, todayStr));
  updateMachineLogStatusLabel();
}

export async function loadMachineStatus() {
  const gridW = byId('gridWasher');
  const gridD = byId('gridDryer');
  if (!gridW || !gridD) return;

  const machines = await apiClient.machines.listMachines();
  const now = Date.now();
  const sorted = [...(machines || [])].sort((a, b) =>
    String(a.nama_mesin || '').localeCompare(String(b.nama_mesin || ''), undefined, {
      numeric: true,
      sensitivity: 'base',
    }),
  );

  let htmlW = '';
  let htmlD = '';

  sorted.forEach((m) => {
    const isAktif = m.status === 'AKTIF' || m.status === 'RUNNING';
    let sisaTeks = '-';

    if (isAktif && m.end_time) {
      const timeLeftMs = m.end_time - now;
      if (timeLeftMs > 0) {
        const totalSec = Math.floor(timeLeftMs / 1000);
        const mins = Math.floor(totalSec / 60);
        const secs = totalSec % 60;
        sisaTeks = `${mins}m ${secs < 10 ? '0' : ''}${secs}s`;
      } else {
        sisaTeks = '0m 00s';
      }
    } else if (isAktif) {
      sisaTeks = `${m.sisa_waktu || 0} Menit`;
    }

    const isDryer = m.tipe !== 'Washer';
    const cardHtml = `<div class="p-3.5 rounded-[20px] border transition-all duration-300 ${
      isAktif
        ? isDryer
          ? 'bg-[#FFFBF2] border-[#EAB668] ring-1 ring-[#D98A1A]/40 shadow-sm'
          : 'bg-[#F2FBFA] border-[#7DD3CF] ring-1 ring-[#0E9F9A]/40 shadow-sm'
        : 'bg-white border-[#E6E1D6] shadow-[0_2px_8px_rgba(13,43,47,0.03)]'
    }">
      <div class="flex justify-between items-center gap-1.5 mb-2">
        <h3 class="font-bold text-xs text-[#0D2B2F] truncate">${escapeHtml(m.nama_mesin)}</h3>
        <span class="px-2 py-0.5 text-xs font-bold rounded-full shrink-0 ${
          isAktif
            ? isDryer
              ? 'bg-[#D98A1A] text-white'
              : 'bg-[#0E9F9A] text-white'
            : 'bg-[#F0EDE5] text-[#7B8E91]'
        }">${isAktif ? 'Aktif' : 'Siaga'}</span>
      </div>
      <div class="my-2 flex justify-center items-center py-2 bg-[#FAF9F6] rounded-2xl border border-[#ECE8DF]">
        ${ICONS.washerDrum(isAktif, isDryer)}
      </div>
      <div class="flex justify-between items-center text-xs pt-2 mt-1 border-t border-[#F0EDE5]">
        <span class="text-[#7B8E91] font-medium">Sisa</span>
        <span class="font-mono font-bold tabular-nums ${isAktif ? (isDryer ? 'text-[#B87212]' : 'text-[#0B7D79]') : 'text-[#9BA8AA]'}">${escapeHtml(sisaTeks)}</span>
      </div>
    </div>`;

    if (m.tipe === 'Washer') htmlW += cardHtml;
    else htmlD += cardHtml;
  });

  gridW.innerHTML = htmlW;
  gridD.innerHTML = htmlD;
}

export function startMachinePolling() {
  stopMachinePolling();
  appState.timers.machinePoll = setInterval(() => {
    if (appState.activeTab === 'tab-mesin') {
      loadMachineStatus();
    }
  }, 1000);
}

export function stopMachinePolling() {
  if (appState.timers.machinePoll) {
    clearInterval(appState.timers.machinePoll);
    appState.timers.machinePoll = null;
  }
}

export function initMachinesModule() {
  byId('mesinLapTanggal')?.addEventListener('change', updateMachineLogStatusLabel);

  byId('btnRefreshLogMesin')?.addEventListener('click', async () => {
    await loadAllMachineLogs();
    showToast('Log penggunaan mesin diperbarui.', 'success');
  });

  byId('btnExportMesinExcel')?.addEventListener('click', async () => {
    try {
      const tgl = byId('mesinLapTanggal')?.value || getTodayStr();
      const [logs, settings] = await Promise.all([loadAllMachineLogs(), apiClient.settings.getSettings()]);
      await exportMachineUsageExcel(tgl, logs, settings.laundryNama);
    } catch (err) {
      showToast(`Gagal export penggunaan mesin: ${err.message}`, 'error');
    }
  });
}
