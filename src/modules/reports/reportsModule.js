import { EVENTS, MONTH_NAMES, MONTH_SHORT_NAMES, ROLES } from '../../config/constants.js';
import { apiClient } from '../../data/apiClient.js';
import { appState } from '../../core/state.js';
import { byId, escapeHtml } from '../../core/dom.js';
import { customConfirm, showToast } from '../../core/dialogs.js';
import { eventBus } from '../../core/events.js';
import { formatRp, getCurrentYear, getCurrentYearMonth, getTodayStr, shiftDateStr } from '../../core/formatters.js';
import { ICONS } from '../../core/icons.js';
import { calculateDailyFinancials } from '../../services/accountingService.js';
import { recordShortNota } from '../../services/notaService.js';
import { openReceiptPreview } from '../../services/receiptService.js';
import {
  exportDailyJournalExcel,
  exportMonthlyCompleteExcel,
  exportMonthlyPiutangExcel,
  exportMonthlyStockPurchaseExcel,
  exportYearlyCompleteExcel,
} from '../../services/excelService.js';
import { loadAllMachineLogs } from '../machines/machinesModule.js';

function isAdmin() {
  return apiClient.auth.getSession()?.role === ROLES.ADMIN;
}

function renderDailyRowBadge(row) {
  switch (row.badgeType) {
    case 'PIUTANG':
      return '<span class="px-2.5 py-0.5 bg-[#FDECEB] text-[#C83E31] font-bold rounded-full text-xs">Piutang</span>';
    case 'PIUTANG_SUDAH_LUNAS':
      return `<span class="px-2.5 py-0.5 bg-[#FEF4E2] text-[#9A5E0C] font-bold rounded-full text-xs">${escapeHtml(row.status_metode)}</span>`;
    case 'PELUNASAN_QRIS':
      return '<span class="px-2.5 py-0.5 bg-[#EEF2FF] text-[#4338CA] font-bold rounded-full text-xs">Pelunasan • QRIS</span>';
    case 'PELUNASAN_TUNAI':
      return '<span class="px-2.5 py-0.5 bg-[#E3F5F4] text-[#0B7D79] font-bold rounded-full text-xs">Pelunasan • Tunai</span>';
    case 'LUNAS_QRIS':
      return '<span class="px-2.5 py-0.5 bg-[#EEF2FF] text-[#4338CA] font-bold rounded-full text-xs">Lunas • QRIS</span>';
    case 'TOPUP_TUNAI':
      return '<span class="px-2.5 py-0.5 bg-[#E3F5F4] text-[#0B7D79] font-bold rounded-full text-xs">Top Up • Tunai</span>';
    default:
      return '<span class="px-2.5 py-0.5 bg-[#E3F5F4] text-[#0B7D79] font-bold rounded-full text-xs">Lunas • Tunai</span>';
  }
}

export async function loadDailyReport() {
  const tgl = byId('lapTanggal')?.value || getTodayStr();
  const elLabel = byId('labelHariAktif');
  if (elLabel) elLabel.innerText = `Tanggal: ${tgl}`;

  const admin = isAdmin();
  const [orders, ledgerEntries, topups, allExpenses] = await Promise.all([
    apiClient.orders.listByDate(tgl),
    apiClient.orders.listLedgerByDate(tgl),
    apiClient.members.listTopupsByDate(tgl),
    apiClient.expenses.list(),
  ]);

  (orders || []).forEach((r) => recordShortNota(r.no_nota));

  const { displayRows, expensesToday, summary } = calculateDailyFinancials({
    tanggal: tgl,
    orders,
    ledgerEntries,
    topups,
    expenses: allExpenses,
  });

  appState.dailyExpensesExport = expensesToday;
  appState.dailyExport = displayRows;
  appState.dailyCashSummary = summary;

  const container = byId('listLaporanHarian');
  if (!container) return;

  if (displayRows.length === 0) {
    container.innerHTML =
      '<div class="atelier-card-muted p-6 text-center text-sm text-[#7B8E91]">Tidak ada transaksi pada tanggal ini.</div>';
  } else {
    container.innerHTML = displayRows
      .map((row, rowIdx) => {
        const isTopup = row.rowType === 'TOPUP';
        const isSettlement = row.rowType === 'PIUTANG_SETTLEMENT';
        const cardBorder = isTopup
          ? 'border-l-4 border-l-[#0E9F9A]'
          : isSettlement
            ? 'border-l-4 border-l-[#4338CA]'
            : '';

        let deleteBtn = '';
        if (admin && row.deletable) {
          if (isTopup) {
            deleteBtn = `<button type="button" data-action="delete-topup" data-id="${escapeHtml(row.topup_id)}" aria-label="Hapus topup"
              class="min-w-[44px] min-h-[44px] px-3 py-2 text-[#C83E31] bg-[#FDECEB] hover:bg-[#FAD6D3] rounded-xl inline-flex items-center justify-center">
              ${ICONS.trash('w-4 h-4')}
            </button>`;
          } else {
            deleteBtn = `<button type="button" data-action="delete-order" data-nota="${escapeHtml(row.no_nota)}" aria-label="Hapus order"
              class="min-w-[44px] min-h-[44px] px-3 py-2 text-[#C83E31] bg-[#FDECEB] hover:bg-[#FAD6D3] rounded-xl inline-flex items-center justify-center">
              ${ICONS.trash('w-4 h-4')}
            </button>`;
          }
        }

        const subDesc = isSettlement
          ? `Pelunasan nota tgl ${escapeHtml(row.tgl_transaksi)} • Kasir ${escapeHtml(row.kasir)}`
          : `${escapeHtml(row.jenis)} • Kasir ${escapeHtml(row.kasir)}`;

        return `<article class="atelier-card p-4 space-y-3 ${cardBorder}">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="font-mono text-xs font-bold px-2.5 py-0.5 rounded-lg bg-[#F0EDE5] text-[#0D2B2F]">${escapeHtml(row.no_nota)}</span>
                ${renderDailyRowBadge(row)}
              </div>
              <h4 class="font-bold text-sm text-[#0D2B2F] mt-1.5 truncate">${escapeHtml(row.nama_pelanggan)}</h4>
              <p class="text-xs text-[#7B8E91]">${subDesc}</p>
            </div>
            <div class="font-extrabold text-sm ${isTopup || isSettlement ? 'text-[#0B7D79]' : 'text-[#0D2B2F]'} tabular-nums shrink-0">${formatRp(row.total)}</div>
          </div>
          <div class="flex gap-2 pt-2.5 border-t border-[#F0EDE5]">
            <button type="button" data-action="reprint-daily" data-index="${rowIdx}"
              class="flex-1 min-h-[44px] px-3 py-2 text-[#0D2B2F] font-bold text-xs bg-[#F0EDE5] hover:bg-[#E6E1D6] rounded-xl inline-flex items-center justify-center gap-2">
              ${ICONS.printer('w-4 h-4')}
              <span>Lihat Struk</span>
            </button>
            ${deleteBtn}
          </div>
        </article>`;
      })
      .join('');
  }

  byId('lblTotalOmsetHarian').innerText = formatRp(summary.totalOmsetHariIni);
  byId('lblOmsetTunaiHarian').innerText = formatRp(summary.omsetTunaiHariIni);
  byId('lblOmsetQrisHarian').innerText = formatRp(summary.omsetQrisHariIni);
  byId('lblTotalPiutangHarian').innerText = formatRp(summary.piutangDibuatHariIni);
  byId('lblNilaiTunaiHarian').innerText = formatRp(summary.nilaiTunaiBersih);

  byId('calcPendapatanPenjualan').innerText = formatRp(summary.pendapatanPenjualan);
  byId('calcTopup').innerText = formatRp(summary.totalTopup);
  byId('calcPelunasanPiutang').innerText = formatRp(summary.pembayaranPiutang);
  byId('calcTotalOmsetGabungan').innerText = formatRp(summary.totalOmsetGabungan);
  byId('calcPiutangBaru').innerText = formatRp(summary.piutangBaru);
  byId('calcQris').innerText = formatRp(summary.qris);
  byId('calcPengeluaran').innerText = formatRp(summary.pengeluaran);
  byId('calcTotalTunaiAkhir').innerText = formatRp(summary.totalTunaiAkhir);
}

function renderMonthlyDailyChart(dates, dateSet) {
  const canvasEl = byId('barChartBulananHarian');
  if (!canvasEl || typeof window.Chart === 'undefined') return;

  if (appState.charts.monthlyDaily) appState.charts.monthlyDaily.destroy();
  appState.charts.monthlyDaily = new window.Chart(canvasEl.getContext('2d'), {
    type: 'bar',
    data: {
      labels: dates,
      datasets: [
        { label: 'Omset', data: dates.map((d) => dateSet[d].omset), backgroundColor: '#0E9F9A', borderRadius: 6 },
        { label: 'Pengeluaran', data: dates.map((d) => dateSet[d].pengeluaran), backgroundColor: '#D94E3F', borderRadius: 6 },
      ],
    },
    options: { responsive: true, maintainAspectRatio: false },
  });
}

export async function loadMonthlyPiutangReport() {
  const bulan = byId('lapBulanInput')?.value || getCurrentYearMonth();
  const rows = await apiClient.orders.listPiutang();
  const piutangAktif = (rows || [])
    .filter((r) => r.tgl_transaksi && r.tgl_transaksi.substring(0, 7) <= bulan)
    .sort((a, b) => String(a.tgl_transaksi).localeCompare(String(b.tgl_transaksi)));

  appState.monthlyPiutangExport = piutangAktif;
  const container = byId('listPiutangBulananLaporan');
  if (!container) return;

  if (piutangAktif.length === 0) {
    container.innerHTML =
      '<div class="bg-slate-50 border border-dashed border-slate-200 rounded-xl p-4 text-center text-sm text-slate-400">Tidak ada piutang aktif sampai bulan ini.</div>';
    return;
  }

  let totalPiutang = 0;
  const itemsHtml = piutangAktif
    .map((r) => {
      recordShortNota(r.no_nota);
      totalPiutang += Number(r.total) || 0;
      const isBulanLalu = r.tgl_transaksi && !r.tgl_transaksi.startsWith(bulan);
      return `<div class="p-3 rounded-xl border ${isBulanLalu ? 'bg-amber-50/50 border-amber-200' : 'bg-white border-slate-200'} flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="font-mono text-xs font-bold text-slate-700">${escapeHtml(r.no_nota)}</span>
            <span class="text-xs text-slate-500">${escapeHtml(r.tgl_transaksi)}</span>
            ${isBulanLalu ? '<span class="px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded text-xs font-bold">Bulan Lalu</span>' : ''}
          </div>
          <div class="font-bold text-sm text-slate-800 truncate mt-0.5">${escapeHtml(r.nama_pelanggan)}</div>
        </div>
        <div class="font-extrabold text-sm text-rose-600 shrink-0">${formatRp(r.total)}</div>
      </div>`;
    })
    .join('');

  container.innerHTML = `${itemsHtml}<div class="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between text-xs font-black text-rose-800">
    <span>TOTAL PIUTANG AKTIF (${escapeHtml(bulan)})</span>
    <span class="text-sm">${formatRp(totalPiutang)}</span>
  </div>`;
}

export async function loadMonthlyStockPurchaseReport() {
  const bulan = byId('lapBulanInput')?.value || getCurrentYearMonth();
  const rows = await apiClient.expenses.list();
  const pembelianBulan = (rows || []).filter(
    (r) => r.kategori === 'Pembelian Barang' && r.tanggal && r.tanggal.startsWith(bulan),
  );
  appState.monthlyStockPurchaseExport = pembelianBulan;
  const container = byId('listLaporanPembelianBarang');
  if (!container) return;

  if (pembelianBulan.length === 0) {
    container.innerHTML =
      '<div class="bg-slate-50 border border-dashed border-slate-200 rounded-xl p-4 text-center text-sm text-slate-400">Tidak ada pembelian barang pada bulan ini.</div>';
    return;
  }

  container.innerHTML = pembelianBulan
    .map(
      (r) => `<div class="p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="text-xs text-slate-500">${escapeHtml(r.tanggal)} • Kasir: ${escapeHtml(r.user || 'Admin')}</div>
          <div class="font-bold text-sm text-slate-800 truncate">${escapeHtml(r.keterangan)}</div>
          <div class="text-xs text-slate-600">Qty: ${escapeHtml(r.jumlah)} ${escapeHtml(r.satuan)}</div>
        </div>
        <div class="font-extrabold text-sm text-blue-700 shrink-0">${formatRp(r.total)}</div>
      </div>`,
    )
    .join('');
}

export async function loadMonthlyReport() {
  const bulan = byId('lapBulanInput')?.value || getCurrentYearMonth();
  const [data, allExpenses, allPiutang] = await Promise.all([
    apiClient.orders.getMonthlyDailySummary(bulan),
    apiClient.expenses.list(),
    apiClient.orders.listPiutang(),
  ]);

  const rowsHarian = data?.harian || [];
  (allPiutang || []).forEach((p) => recordShortNota(p.no_nota));

  const totalPiutangSampaiBulan = (allPiutang || [])
    .filter((p) => p.tgl_transaksi && p.tgl_transaksi.substring(0, 7) <= bulan)
    .reduce((acc, p) => acc + (Number(p.total) || 0), 0);

  const expMap = {};
  (allExpenses || []).forEach((ex) => {
    if (ex.tanggal && ex.tanggal.startsWith(bulan)) {
      expMap[ex.tanggal] = (expMap[ex.tanggal] || 0) + (Number(ex.total) || 0);
    }
  });

  const dateSet = {};
  rowsHarian.forEach((h) => {
    dateSet[h.tanggal] = { omset: h.omset, pengeluaran: expMap[h.tanggal] || 0 };
  });
  Object.keys(expMap).forEach((dt) => {
    if (!dateSet[dt]) dateSet[dt] = { omset: 0, pengeluaran: expMap[dt] };
  });

  const sortedDates = Object.keys(dateSet).sort();
  const container = byId('listLaporanBulanan');
  if (!container) return;

  let kumulatifOmset = 0;
  let kumulatifExp = 0;
  appState.monthlyExport = [];

  if (sortedDates.length === 0) {
    container.innerHTML =
      '<div class="bg-slate-50 border border-dashed border-slate-200 rounded-xl p-4 text-center text-sm text-slate-400">Belum ada data rekap bulan ini.</div>';
  } else {
    container.innerHTML = sortedDates
      .map((dt) => {
        const omsetVal = dateSet[dt].omset;
        const expVal = dateSet[dt].pengeluaran;
        kumulatifOmset += omsetVal;
        kumulatifExp += expVal;
        appState.monthlyExport.push({ tanggal: dt, omset: omsetVal, pengeluaran: expVal });

        return `<div class="p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2">
          <div class="font-bold text-xs text-slate-700">${escapeHtml(dt)}</div>
          <div class="text-right text-xs space-y-0.5">
            <div class="font-bold text-blue-700">+ ${formatRp(omsetVal)}</div>
            <div class="font-bold text-rose-600">- ${formatRp(expVal)}</div>
          </div>
        </div>`;
      })
      .join('');
  }

  byId('lblBulanOmsetTotal').innerText = formatRp(kumulatifOmset);
  byId('lblBulanPiutangBelum').innerText = formatRp(totalPiutangSampaiBulan);
  byId('lblBulanPengeluaranTotal').innerText = formatRp(kumulatifExp);
  byId('lblBulanHasilBersih').innerText = formatRp(kumulatifOmset - kumulatifExp);

  renderMonthlyDailyChart(sortedDates, dateSet);
  await Promise.all([loadMonthlyPiutangReport(), loadMonthlyStockPurchaseReport()]);
}

export async function loadYearlyReport() {
  const tahun = byId('lapTahunInput')?.value || getCurrentYear();
  const data = await apiClient.orders.getYearlyChartSummary(tahun);

  const dOmset = Array(12).fill(0);
  const dPengeluaran = Array(12).fill(0);

  (data?.penjualan_barang_jasa || []).forEach((pj) => {
    const idx = parseInt(pj.bulan, 10) - 1;
    if (idx >= 0 && idx < 12) dOmset[idx] = pj.total;
  });
  (data?.pengeluaran_bulanan || []).forEach((ex) => {
    const idx = parseInt(ex.bulan, 10) - 1;
    if (idx >= 0 && idx < 12) dPengeluaran[idx] = ex.total;
  });

  const canvasEl = byId('barChartTahunan');
  if (canvasEl && typeof window.Chart !== 'undefined') {
    if (appState.charts.yearly) appState.charts.yearly.destroy();
    appState.charts.yearly = new window.Chart(canvasEl.getContext('2d'), {
      type: 'bar',
      data: {
        labels: MONTH_SHORT_NAMES,
        datasets: [
          { label: 'Omset', data: dOmset, backgroundColor: '#0E9F9A', borderRadius: 6 },
          { label: 'Pengeluaran', data: dPengeluaran, backgroundColor: '#D94E3F', borderRadius: 6 },
        ],
      },
      options: { responsive: true, maintainAspectRatio: false },
    });
  }

  const container = byId('listLaporanTahunan');
  if (!container) return;

  let totalOmset = 0;
  let totalExp = 0;
  let totalLaba = 0;
  appState.yearlyExport = [];

  container.innerHTML = MONTH_NAMES.map((namaBulan, i) => {
    const omsetBln = dOmset[i];
    const expBln = dPengeluaran[i];
    const labaBln = omsetBln - expBln;
    totalOmset += omsetBln;
    totalExp += expBln;
    totalLaba += labaBln;
    appState.yearlyExport.push({ nama_bulan: namaBulan, omset: omsetBln, pengeluaran: expBln, laba: labaBln });

    return `<div class="p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2">
      <div>
        <div class="font-bold text-sm text-slate-800">${namaBulan}</div>
        <div class="text-xs text-slate-500">Omset ${formatRp(omsetBln)} • Keluar ${formatRp(expBln)}</div>
      </div>
      <div class="text-right shrink-0">
        <div class="text-xs text-slate-400">Laba</div>
        <div class="font-extrabold text-sm ${labaBln >= 0 ? 'text-emerald-600' : 'text-rose-600'}">${formatRp(labaBln)}</div>
      </div>
    </div>`;
  }).join('');

  if (byId('thnTotalOmset')) byId('thnTotalOmset').innerText = formatRp(totalOmset);
  if (byId('thnTotalExp')) byId('thnTotalExp').innerText = formatRp(totalExp);
  if (byId('thnTotalLaba')) byId('thnTotalLaba').innerText = formatRp(totalLaba);
}

export async function loadAllReports() {
  await loadDailyReport();
  if (isAdmin()) {
    await Promise.all([loadMonthlyReport(), loadYearlyReport()]);
  }
}

async function handleExportDailyExcel() {
  try {
    const tglAktif = byId('lapTanggal')?.value || getTodayStr();
    const [orders, ledgerEntries, topups, allExpenses, allLogs, settings] = await Promise.all([
      apiClient.orders.listByDate(tglAktif),
      apiClient.orders.listLedgerByDate(tglAktif),
      apiClient.members.listTopupsByDate(tglAktif),
      apiClient.expenses.list(),
      loadAllMachineLogs(),
      apiClient.settings.getSettings(),
    ]);
    const logsHariIni = (allLogs || []).filter((item) => item.tanggal === tglAktif);

    await exportDailyJournalExcel({
      tglAktif,
      orders,
      ledgerEntries,
      topups,
      allExpenses,
      logsHariIni,
      storeName: settings.laundryNama,
    });
  } catch (err) {
    showToast(`Gagal export jurnal harian: ${err.message}`, 'error');
  }
}

async function handleExportMonthlyCompleteExcel() {
  try {
    const bulan = byId('lapBulanInput')?.value || getCurrentYearMonth();
    const [year, month] = bulan.split('-').map((n) => parseInt(n, 10));
    const daysInMonth = new Date(year, month, 0).getDate();
    const dateStrs = Array.from({ length: daysInMonth }, (_, idx) => `${bulan}-${String(idx + 1).padStart(2, '0')}`);

    const [allOrders, allLedger, allTopups, allExpenses, allLogs, settings] = await Promise.all([
      apiClient.orders.listAll(),
      apiClient.orders.listAllLedger(),
      apiClient.members.listAllTopups(),
      apiClient.expenses.list(),
      loadAllMachineLogs(),
      apiClient.settings.getSettings(),
    ]);

    const logsBulan = (allLogs || []).filter((item) => item.tanggal && item.tanggal.startsWith(bulan));

    await exportMonthlyCompleteExcel({
      bulan,
      dateStrs,
      allOrders,
      allLedger,
      allTopups,
      allExpenses,
      logsBulan,
      storeName: settings.laundryNama,
    });
  } catch (err) {
    showToast(`Gagal export bulanan komplit: ${err.message}`, 'error');
  }
}

async function handleExportYearlyExcel() {
  try {
    const tahunAktif = String(byId('lapTahunInput')?.value || getCurrentYear()).trim();
    const monthStrings = Array.from({ length: 12 }, (_, idx) => `${tahunAktif}-${String(idx + 1).padStart(2, '0')}`);

    const [grafikData, allExpenses, allPiutang, detailPerBulan, allLogs, settings] = await Promise.all([
      apiClient.orders.getYearlyChartSummary(tahunAktif),
      apiClient.expenses.list(),
      apiClient.orders.listPiutang(),
      Promise.all(monthStrings.map((m) => apiClient.orders.getMonthlyDailySummary(m))),
      loadAllMachineLogs(),
      apiClient.settings.getSettings(),
    ]);

    const logsTahun = (allLogs || []).filter((item) => item.tanggal && item.tanggal.startsWith(tahunAktif));

    await exportYearlyCompleteExcel({
      tahunAktif,
      grafikData,
      allExpenses,
      allPiutang,
      detailPerBulan,
      logsTahun,
      storeName: settings.laundryNama,
    });
  } catch (err) {
    showToast(`Gagal export tahunan: ${err.message}`, 'error');
  }
}

export function initReportsModule() {
  byId('btnHariSebelumnya')?.addEventListener('click', () => {
    const input = byId('lapTanggal');
    input.value = shiftDateStr(input.value, -1);
    loadDailyReport();
  });

  byId('btnHariBerikutnya')?.addEventListener('click', () => {
    const input = byId('lapTanggal');
    input.value = shiftDateStr(input.value, 1);
    loadDailyReport();
  });

  byId('lapTanggal')?.addEventListener('change', loadDailyReport);
  byId('lapBulanInput')?.addEventListener('change', loadMonthlyReport);
  byId('lapTahunInput')?.addEventListener('change', loadYearlyReport);

  byId('btnExportHarian')?.addEventListener('click', handleExportDailyExcel);
  byId('btnExportBulananKomplit')?.addEventListener('click', handleExportMonthlyCompleteExcel);
  byId('btnExportTahunan')?.addEventListener('click', handleExportYearlyExcel);

  byId('btnExportPembelianBarang')?.addEventListener('click', async () => {
    try {
      const bulan = byId('lapBulanInput')?.value || getCurrentYearMonth();
      const settings = await apiClient.settings.getSettings();
      await exportMonthlyStockPurchaseExcel(bulan, appState.monthlyStockPurchaseExport, settings.laundryNama);
    } catch (err) {
      showToast(`Gagal export pembelian barang: ${err.message}`, 'error');
    }
  });

  byId('btnExportPiutangBulanan')?.addEventListener('click', async () => {
    try {
      const bulan = byId('lapBulanInput')?.value || getCurrentYearMonth();
      const settings = await apiClient.settings.getSettings();
      await exportMonthlyPiutangExcel(bulan, appState.monthlyPiutangExport, settings.laundryNama);
    } catch (err) {
      showToast(`Gagal export piutang: ${err.message}`, 'error');
    }
  });

  // Daily card actions
  byId('listLaporanHarian')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const { action } = btn.dataset;

    if (action === 'reprint-daily') {
      const item = appState.dailyExport[parseInt(btn.dataset.index, 10)];
      if (!item) {
        showToast('Data transaksi tidak ditemukan!', 'error');
        return;
      }
      openReceiptPreview({
        no_nota: item.no_nota,
        tgl_transaksi: item.tgl_transaksi || byId('lapTanggal')?.value || getTodayStr(),
        kasir: item.kasir || 'Admin',
        nama_pelanggan: item.nama_pelanggan,
        tgl_selesai: item.tgl_selesai || '-',
        jam_selesai: item.jam_selesai || '',
        status_bayar: item.status_bayar || 'LUNAS',
        metode_bayar: item.metode_bayar || 'TUNAI',
        items:
          item.items && item.items.length > 0
            ? item.items
            : [{ nama: item.jenis || 'Transaksi Laundry', qty: 1, harga: item.total }],
        subtotal: item.subtotal !== undefined ? item.subtotal : item.total,
        diskon: item.diskon || 0,
        total: item.total,
      });
    } else if (action === 'delete-order') {
      if (!isAdmin()) {
        showToast('Akses ditolak!', 'error');
        return;
      }
      const noNota = btn.dataset.nota;
      customConfirm(
        `Yakin ingin menghapus transaksi nota ${noNota}? Stok barang, antrean kiloan, dan buku kas terkait akan di-rollback otomatis.`,
        async () => {
          const res = await apiClient.orders.remove(noNota);
          if (res.status === 'SUCCESS') {
            showToast(res.message || 'Transaksi dihapus.', 'success');
            eventBus.emit(EVENTS.ORDER_CHANGED);
            eventBus.emit(EVENTS.PRODUCT_CHANGED);
          } else {
            showToast(res.message || 'Gagal menghapus transaksi.', 'error');
          }
        },
      );
    } else if (action === 'delete-topup') {
      if (!isAdmin()) {
        showToast('Akses ditolak!', 'error');
        return;
      }
      customConfirm(
        'Yakin ingin menghapus riwayat topup ini? Saldo member terkait akan dikurangi kembali secara otomatis.',
        async () => {
          const res = await apiClient.members.removeTopup(btn.dataset.id);
          if (res.status === 'SUCCESS') {
            showToast(res.message || 'Riwayat topup dihapus.', 'success');
            eventBus.emit(EVENTS.TOPUP_CHANGED);
            eventBus.emit(EVENTS.MEMBER_CHANGED);
          } else {
            showToast(res.message || 'Gagal menghapus riwayat topup.', 'error');
          }
        },
      );
    }
  });

  eventBus.on(EVENTS.ORDER_CHANGED, loadAllReports);
  eventBus.on(EVENTS.EXPENSE_CHANGED, loadAllReports);
  eventBus.on(EVENTS.TOPUP_CHANGED, loadAllReports);
}
