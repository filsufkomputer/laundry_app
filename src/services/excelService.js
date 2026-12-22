import { DEFAULT_SETTINGS, MONTH_NAMES } from '../config/constants.js';
import { showToast } from '../core/dialogs.js';
import { getTodayStr } from '../core/formatters.js';
import { sanitizeExcelCell } from '../core/security.js';
import { buildDailyJournalEntries, calculateDailyFinancials } from './accountingService.js';

/**
 * Sanitizes all 2D sheet arrays against CSV/Excel Formula Injection (CWE-1236).
 */
function safeAoaToSheet(XLSXLib, aoa) {
  const safeRows = (aoa || []).map((row) =>
    Array.isArray(row) ? row.map((cell) => sanitizeExcelCell(cell)) : row,
  );
  return XLSXLib.utils.aoa_to_sheet(safeRows);
}

/**
 * Ensures SheetJS (XLSX) is loaded from local vendor folder first, falling back to CDN.
 */
export function ensureXlsxLoaded() {
  if (typeof window.XLSX !== 'undefined' && window.XLSX && window.XLSX.utils) {
    return Promise.resolve(window.XLSX);
  }

  return new Promise((resolve, reject) => {
    const urls = [
      'public/vendor/xlsx.full.min.js',
      '/public/vendor/xlsx.full.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
    ];

    const tryLoad = (idx) => {
      if (idx >= urls.length) {
        reject(new Error('Library Excel (xlsx.full.min.js) tidak ditemukan.'));
        return;
      }
      const script = document.createElement('script');
      script.src = urls[idx];
      script.onload = () => {
        if (window.XLSX && window.XLSX.utils) resolve(window.XLSX);
        else tryLoad(idx + 1);
      };
      script.onerror = () => tryLoad(idx + 1);
      document.head.appendChild(script);
    };

    tryLoad(0);
  });
}

export function downloadWorkbook(XLSXLib, wb, filename) {
  const wbout = XLSXLib.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbout], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  }, 250);
  showToast(`Mengunduh file ke Downloads: ${filename}`, 'success');
}

export function normalizeMachineLog(raw, fallbackDate) {
  const tglFull = String(
    raw.tanggal || raw.tgl || raw.created_at || raw.waktu || fallbackDate || getTodayStr(),
  );
  const tglOnly = tglFull.substring(0, 10);
  return {
    tanggal: tglOnly,
    waktu: String(raw.waktu || raw.jam || (tglFull.length > 10 ? tglFull.substring(11, 19) : '-')),
    nama_mesin: String(
      raw.nama_mesin || raw.mesin || raw.machine_name || `Mesin #${raw.machine_id || raw.id || '-'}`,
    ),
    tipe: String(
      raw.tipe ||
        raw.type ||
        (raw.nama_mesin && String(raw.nama_mesin).toLowerCase().includes('dryer') ? 'Dryer' : 'Washer'),
    ),
    rfid_id: String(raw.rfid_id || raw.rfid || raw.id_tap || '-'),
    nama_member: String(raw.nama_member || raw.member || raw.pelanggan || '-'),
    durasi: raw.durasi || raw.waktu_menit || raw.sisa_waktu || '-',
    tarif: parseFloat(raw.tarif || raw.biaya || raw.harga || raw.jumlah || 0) || 0,
    user: String(raw.user || raw.kasir || 'System/RFID'),
  };
}

export function buildMachineLogRows(logs) {
  const rows = [
    [
      'No', 'Tanggal', 'Waktu', 'Nama Mesin', 'Tipe',
      'RFID ID', 'Nama Member', 'Durasi (Mnt)', 'Tarif / Biaya (Rp)', 'User / Kasir',
    ],
  ];
  let totalTarif = 0;
  (logs || []).forEach((item, idx) => {
    totalTarif += item.tarif || 0;
    rows.push([
      idx + 1,
      item.tanggal,
      item.waktu,
      item.nama_mesin,
      item.tipe,
      item.rfid_id,
      item.nama_member,
      item.durasi,
      item.tarif || 0,
      item.user,
    ]);
  });
  rows.push([], ['', '', '', '', '', '', '', 'TOTAL TARIF:', totalTarif, '']);
  return rows;
}

export async function exportMachineUsageExcel(tanggal, allLogs, storeName = DEFAULT_SETTINGS.laundryNama) {
  const XLSXLib = await ensureXlsxLoaded();
  const filtered = (allLogs || []).filter((item) => item.tanggal === tanggal);
  if (filtered.length === 0) {
    showToast(`Tidak ada data penggunaan mesin pada tanggal ${tanggal} untuk diexport!`, 'warn');
    return;
  }

  const wsData = [
    [storeName.toUpperCase()],
    ['LAPORAN PENGGUNAAN MESIN (TAP MESIN)'],
    [`Tanggal: ${tanggal}`],
    [],
  ].concat(buildMachineLogRows(filtered));

  const ws = safeAoaToSheet(XLSXLib, wsData);
  const wb = XLSXLib.utils.book_new();
  XLSXLib.utils.book_append_sheet(wb, ws, 'Penggunaan Mesin');
  downloadWorkbook(XLSXLib, wb, `Laporan-Penggunaan-Mesin-${tanggal}.xlsx`);
}

export async function exportExpensesExcel(expenses, periodeBulan, storeName = DEFAULT_SETTINGS.laundryNama) {
  if (!expenses || expenses.length === 0) {
    showToast('Tidak ada data untuk diexport!', 'warn');
    return;
  }
  const XLSXLib = await ensureXlsxLoaded();
  const wsData = [
    [storeName.toUpperCase()],
    ['LAPORAN PENGELUARAN'],
    [`Periode: ${periodeBulan}`],
    [],
    ['No', 'Tanggal', 'Kategori', 'Keterangan', 'Jumlah', 'Total (Rp)', 'User / Kasir'],
  ];

  let grandTotal = 0;
  expenses.forEach((item, idx) => {
    grandTotal += item.total || 0;
    wsData.push([
      idx + 1,
      item.tanggal,
      item.kategori,
      item.keterangan,
      item.satuan !== '-' ? `${item.jumlah} ${item.satuan}` : '-',
      item.total || 0,
      item.user || 'Admin',
    ]);
  });
  wsData.push([], ['', '', '', '', 'TOTAL:', grandTotal, '']);

  const ws = safeAoaToSheet(XLSXLib, wsData);
  const wb = XLSXLib.utils.book_new();
  XLSXLib.utils.book_append_sheet(wb, ws, 'Pengeluaran');
  downloadWorkbook(XLSXLib, wb, `Laporan-Pengeluaran-${periodeBulan}.xlsx`);
}

export async function exportDailyJournalExcel({
  tglAktif,
  orders = [],
  ledgerEntries = [],
  topups = [],
  allExpenses = [],
  logsHariIni = [],
  storeName = DEFAULT_SETTINGS.laundryNama,
}) {
  const journalEntries = buildDailyJournalEntries({
    tanggal: tglAktif,
    orders,
    ledgerEntries,
    topups,
    expenses: allExpenses,
  });

  if (journalEntries.length === 0) {
    showToast('Tidak ada data transaksi atau pengeluaran pada tanggal ini untuk diexport!', 'warn');
    return;
  }

  const { summary: cashSummary } = calculateDailyFinancials({
    tanggal: tglAktif,
    orders,
    ledgerEntries,
    topups,
    expenses: allExpenses,
  });

  const XLSXLib = await ensureXlsxLoaded();
  const wsData = [
    [storeName.toUpperCase()],
    ['JURNAL HARIAN (DAILY JOURNAL - DOUBLE ENTRY)'],
    [`Tanggal: ${tglAktif}`],
    [],
    ['No', 'Tanggal', 'No. Bukti / Nota', 'Keterangan / Akun', 'Debit (Rp)', 'Kredit (Rp)', 'User / Kasir'],
  ];

  let totalDebit = 0;
  let totalKredit = 0;

  journalEntries.forEach((entry, idx) => {
    wsData.push([idx + 1, entry.tanggal, entry.bukti, entry.debitAccount, entry.amount, '', entry.user]);
    totalDebit += entry.amount;

    wsData.push(['', '', '', `   ${entry.creditAccount}`, '', entry.amount, entry.user]);
    totalKredit += entry.amount;
  });

  wsData.push([], ['', '', '', 'TOTAL DEBIT & KREDIT', totalDebit, totalKredit, '']);
  wsData.push([], [], ['', '', '', 'RINCIAN KALKULASI TOTAL TUNAI (HARIAN)', '', '', '']);
  wsData.push(['', '', '', '1. Pendapatan Penjualan (Jasa/Barang)', cashSummary.pendapatanPenjualan, '', '']);
  wsData.push(['', '', '', '2. Top Up / Pendaftaran Tap Member', cashSummary.totalTopup, '', '']);
  wsData.push(['', '', '', '3. Pembayaran Piutang (Pelunasan Hari Ini)', cashSummary.pembayaranPiutang, '', '']);
  wsData.push(['', '', '', 'Total Omset & Penerimaan Gabungan', cashSummary.totalOmsetGabungan, '', '']);
  wsData.push(['', '', '', '(-) Piutang Baru (Belum Masuk Kas)', cashSummary.piutangBaru, '', '']);
  wsData.push(['', '', '', '(-) Pembayaran QRIS (Penjualan + Pelunasan QRIS)', cashSummary.qris, '', '']);
  wsData.push(['', '', '', '(-) Pengeluaran Hari Ini', cashSummary.pengeluaran, '', '']);
  wsData.push(['', '', '', '= TOTAL TUNAI (KAS BERSIH DI LACI)', cashSummary.totalTunaiAkhir, '', '']);

  const wb = XLSXLib.utils.book_new();
  XLSXLib.utils.book_append_sheet(wb, safeAoaToSheet(XLSXLib, wsData), 'Jurnal Harian');

  const wsMesinData = [
    [storeName.toUpperCase()],
    ['PENGGUNAAN MESIN HARIAN (TAP MESIN)'],
    [`Tanggal: ${tglAktif}`],
    [],
  ].concat(buildMachineLogRows(logsHariIni));

  XLSXLib.utils.book_append_sheet(wb, safeAoaToSheet(XLSXLib, wsMesinData), 'Penggunaan Mesin');
  downloadWorkbook(XLSXLib, wb, `Jurnal-Harian-${tglAktif}.xlsx`);
}

export async function exportMonthlyCompleteExcel({
  bulan,
  dateStrs,
  allOrders = [],
  allLedger = [],
  allTopups = [],
  allExpenses = [],
  logsBulan = [],
  storeName = DEFAULT_SETTINGS.laundryNama,
}) {
  const XLSXLib = await ensureXlsxLoaded();

  const ws1Data = [
    [storeName.toUpperCase()],
    ['JURNAL HARIAN KOMPLIT (BULANAN - DOUBLE ENTRY)'],
    [`Periode Bulan: ${bulan}`],
    [],
    ['No', 'Tanggal', 'No. Bukti / Nota', 'Keterangan / Akun', 'Debit (Rp)', 'Kredit (Rp)', 'User / Kasir'],
  ];

  const ws2Data = [
    [storeName.toUpperCase()],
    ['RINGKASAN TRANSAKSI & KEUANGAN HARIAN'],
    [`Periode Bulan: ${bulan}`],
    [],
    [
      'Tanggal', 'Pendapatan Penjualan', 'Top Up Member', 'Pembayaran Piutang',
      'Total Omset Gabungan', 'Piutang Baru', 'Pembayaran QRIS (Total)', 'Pengeluaran', 'Nilai Tunai (Kas Laci)',
    ],
  ];

  const ws3Data = [
    [storeName.toUpperCase()],
    ['TREN & DATA GRAFIK HARIAN (OMSET, PENGELUARAN, NILAI TUNAI)'],
    [`Periode Bulan: ${bulan}`],
    [],
    ['Tanggal', 'Total Omset (Rp)', 'Pengeluaran (Rp)', 'Nilai Tunai / Kas Laci (Rp)'],
  ];

  let journalRowIdx = 1;
  let totalJournalDebit = 0;
  let totalJournalKredit = 0;

  let sumPenjualan = 0;
  let sumTopup = 0;
  let sumBayarPiutang = 0;
  let sumOmsetGabungan = 0;
  let sumPiutangBaru = 0;
  let sumQris = 0;
  let sumPengeluaran = 0;
  let sumNilaiTunai = 0;

  dateStrs.forEach((dt) => {
    const entries = buildDailyJournalEntries({
      tanggal: dt,
      orders: allOrders,
      ledgerEntries: allLedger,
      topups: allTopups,
      expenses: allExpenses,
    });

    entries.forEach((entry) => {
      ws1Data.push([journalRowIdx++, entry.tanggal, entry.bukti, entry.debitAccount, entry.amount, '', entry.user]);
      totalJournalDebit += entry.amount;

      ws1Data.push(['', '', '', `   ${entry.creditAccount}`, '', entry.amount, entry.user]);
      totalJournalKredit += entry.amount;
    });

    const { summary } = calculateDailyFinancials({
      tanggal: dt,
      orders: allOrders,
      ledgerEntries: allLedger,
      topups: allTopups,
      expenses: allExpenses,
    });

    sumPenjualan += summary.pendapatanPenjualan;
    sumTopup += summary.totalTopup;
    sumBayarPiutang += summary.pembayaranPiutang;
    sumOmsetGabungan += summary.totalOmsetGabungan;
    sumPiutangBaru += summary.piutangBaru;
    sumQris += summary.qris;
    sumPengeluaran += summary.pengeluaran;
    sumNilaiTunai += summary.totalTunaiAkhir;

    ws2Data.push([
      dt,
      summary.pendapatanPenjualan,
      summary.totalTopup,
      summary.pembayaranPiutang,
      summary.totalOmsetGabungan,
      summary.piutangBaru,
      summary.qris,
      summary.pengeluaran,
      summary.totalTunaiAkhir,
    ]);
    ws3Data.push([dt, summary.pendapatanPenjualan, summary.pengeluaran, summary.totalTunaiAkhir]);
  });

  ws1Data.push([], ['', '', '', 'TOTAL DEBIT & KREDIT', totalJournalDebit, totalJournalKredit, '']);
  ws2Data.push([
    'TOTAL', sumPenjualan, sumTopup, sumBayarPiutang, sumOmsetGabungan,
    sumPiutangBaru, sumQris, sumPengeluaran, sumNilaiTunai,
  ]);

  const ws4Data = [
    [storeName.toUpperCase()],
    ['PENGGUNAAN MESIN BULANAN (TAP MESIN)'],
    [`Periode Bulan: ${bulan}`],
    [],
  ].concat(buildMachineLogRows(logsBulan));

  const wb = XLSXLib.utils.book_new();
  XLSXLib.utils.book_append_sheet(wb, safeAoaToSheet(XLSXLib, ws1Data), 'Jurnal Harian');
  XLSXLib.utils.book_append_sheet(wb, safeAoaToSheet(XLSXLib, ws2Data), 'Ringkasan Keuangan');
  XLSXLib.utils.book_append_sheet(wb, safeAoaToSheet(XLSXLib, ws3Data), 'Tren & Grafik Bulanan');
  XLSXLib.utils.book_append_sheet(wb, safeAoaToSheet(XLSXLib, ws4Data), 'Penggunaan Mesin');

  downloadWorkbook(XLSXLib, wb, `Laporan-Bulanan-Komplit-${bulan}.xlsx`);
}

export async function exportYearlyCompleteExcel({
  tahunAktif,
  grafikData,
  allExpenses,
  allPiutang,
  detailPerBulan,
  logsTahun,
  storeName = DEFAULT_SETTINGS.laundryNama,
}) {
  const XLSXLib = await ensureXlsxLoaded();
  const omsetGrafik = Array(12).fill(0);
  const expGrafik = Array(12).fill(0);

  (grafikData?.penjualan_barang_jasa || []).forEach((pj) => {
    const idx = parseInt(pj.bulan, 10) - 1;
    if (idx >= 0 && idx < 12) omsetGrafik[idx] = parseFloat(pj.total || 0) || 0;
  });
  (grafikData?.pengeluaran_bulanan || []).forEach((ex) => {
    const idx = parseInt(ex.bulan, 10) - 1;
    if (idx >= 0 && idx < 12) expGrafik[idx] = parseFloat(ex.total || 0) || 0;
  });

  const expPerBulan = Array(12).fill(0);
  (allExpenses || []).forEach((ex) => {
    if (ex.tanggal && ex.tanggal.startsWith(`${tahunAktif}-`)) {
      const mIdx = parseInt(ex.tanggal.substring(5, 7), 10) - 1;
      if (mIdx >= 0 && mIdx < 12) expPerBulan[mIdx] += parseFloat(ex.total || 0) || 0;
    }
  });

  const piutangPerBulan = Array(12).fill(0);
  (allPiutang || []).forEach((p) => {
    if (p.tgl_transaksi && p.tgl_transaksi.startsWith(`${tahunAktif}-`)) {
      const mIdx = parseInt(p.tgl_transaksi.substring(5, 7), 10) - 1;
      if (mIdx >= 0 && mIdx < 12) piutangPerBulan[mIdx] += parseFloat(p.total || 0) || 0;
    }
  });

  const ws1Data = [
    [storeName.toUpperCase()],
    ['RINGKASAN TRANSAKSI & KEUANGAN BULANAN (JAN - DES)'],
    [`Tahun: ${tahunAktif}`],
    [],
    ['Bulan', 'Pendapatan Penjualan & Top Up', 'Piutang Belum Lunas', 'Total Omset', 'Pengeluaran', 'Laba / Estimasi Kas Bersih'],
  ];

  let sumOmset = 0;
  let sumPiutang = 0;
  let sumExp = 0;
  let sumLaba = 0;
  const dataGrafikTahunan = [];

  for (let i = 0; i < 12; i++) {
    const mName = MONTH_NAMES[i];
    const harianList = Array.isArray(detailPerBulan[i]?.harian) ? detailPerBulan[i].harian : [];
    const omsetDetail = harianList.reduce((acc, h) => acc + (parseFloat(h.omset || 0) || 0), 0);

    const mOmset = omsetDetail > 0 ? omsetDetail : omsetGrafik[i];
    const mExp = expPerBulan[i] > 0 ? expPerBulan[i] : expGrafik[i];
    const mPiutang = piutangPerBulan[i];
    const mLaba = mOmset - mExp;

    sumOmset += mOmset;
    sumPiutang += mPiutang;
    sumExp += mExp;
    sumLaba += mLaba;

    ws1Data.push([mName, mOmset, mPiutang, mOmset, mExp, mLaba]);
    dataGrafikTahunan.push({ nama_bulan: mName, omset: mOmset, pengeluaran: mExp, laba: mLaba });
  }

  ws1Data.push(['TOTAL', sumOmset, sumPiutang, sumOmset, sumExp, sumLaba]);

  const ws2Data = [
    [storeName.toUpperCase()],
    ['LAPORAN LABA RUGI (PROFIT & LOSS)'],
    [`Periode Tahun: ${tahunAktif}`],
    [],
    ['KETERANGAN', 'NILAI (Rp)'],
    ['1. PENDAPATAN OPERASIONAL', ''],
    ['   Total Pendapatan Penjualan & Top Up', sumOmset],
    [''],
    ['2. BEBAN OPERASIONAL', ''],
    ['   Total Keseluruhan Pengeluaran', sumExp],
    [''],
    ['=====================================', '====================='],
    ['LABA BERSIH TAHUNAN (NET PROFIT)', sumLaba],
    ['=====================================', '====================='],
  ];

  const ws3Data = [
    [storeName.toUpperCase()],
    ['DATA GRAFIK TAHUNAN'],
    [`Tahun: ${tahunAktif}`],
    [],
    ['Bulan', 'Total Omset (Rp)', 'Total Pengeluaran (Rp)', 'Laba Bersih (Rp)'],
    ...dataGrafikTahunan.map((it) => [it.nama_bulan, it.omset, it.pengeluaran, it.laba]),
  ];

  const ws4Data = [
    [storeName.toUpperCase()],
    ['PENGGUNAAN MESIN TAHUNAN (TAP MESIN)'],
    [`Tahun: ${tahunAktif}`],
    [],
  ].concat(buildMachineLogRows(logsTahun));

  const wb = XLSXLib.utils.book_new();
  XLSXLib.utils.book_append_sheet(wb, safeAoaToSheet(XLSXLib, ws1Data), 'Ringkasan Bulanan');
  XLSXLib.utils.book_append_sheet(wb, safeAoaToSheet(XLSXLib, ws2Data), 'Laba Rugi');
  XLSXLib.utils.book_append_sheet(wb, safeAoaToSheet(XLSXLib, ws3Data), 'Tren & Grafik Tahunan');
  XLSXLib.utils.book_append_sheet(wb, safeAoaToSheet(XLSXLib, ws4Data), 'Penggunaan Mesin');

  downloadWorkbook(XLSXLib, wb, `Laporan-Tahunan-Komplit-${tahunAktif}.xlsx`);
}

export async function exportMonthlyPiutangExcel(bulan, rows, storeName = DEFAULT_SETTINGS.laundryNama) {
  if (!rows || rows.length === 0) {
    showToast('Tidak ada data piutang!', 'warn');
    return;
  }
  const XLSXLib = await ensureXlsxLoaded();
  const wsData = [
    [storeName.toUpperCase()],
    ['LAPORAN PIUTANG AKTIF (SAMPAI BULAN INI)'],
    [`Posisi Sampai Bulan: ${bulan}`],
    [],
    ['No. Nota', 'Pelanggan', 'Tanggal Transaksi', 'Total (Rp)'],
  ];

  let total = 0;
  rows.forEach((item) => {
    total += item.total || 0;
    wsData.push([item.no_nota, item.nama_pelanggan, item.tgl_transaksi, item.total || 0]);
  });
  wsData.push([], ['', '', 'TOTAL:', total]);

  const wb = XLSXLib.utils.book_new();
  XLSXLib.utils.book_append_sheet(wb, safeAoaToSheet(XLSXLib, wsData), 'Piutang');
  downloadWorkbook(XLSXLib, wb, `Laporan-Piutang-Aktif-Sampai-${bulan}.xlsx`);
}

export async function exportMonthlyStockPurchaseExcel(bulan, rows, storeName = DEFAULT_SETTINGS.laundryNama) {
  if (!rows || rows.length === 0) {
    showToast('Tidak ada data pembelian barang!', 'warn');
    return;
  }
  const XLSXLib = await ensureXlsxLoaded();
  const wsData = [
    [storeName.toUpperCase()],
    ['LAPORAN PEMBELIAN PRODUK BARANG (STOK)'],
    [`Bulan: ${bulan}`],
    [],
    ['Tanggal', 'Nama Barang', 'Jumlah', 'Total (Rp)', 'User / Kasir'],
  ];

  let total = 0;
  rows.forEach((item) => {
    total += item.total || 0;
    wsData.push([item.tanggal, item.keterangan, `${item.jumlah} ${item.satuan}`, item.total || 0, item.user || 'Admin']);
  });
  wsData.push([], ['', '', 'TOTAL:', total, '']);

  const wb = XLSXLib.utils.book_new();
  XLSXLib.utils.book_append_sheet(wb, safeAoaToSheet(XLSXLib, wsData), 'Pembelian Barang');
  downloadWorkbook(XLSXLib, wb, `Laporan-Pembelian-Barang-${bulan}.xlsx`);
}

export async function exportMembersExcel(members, storeName = DEFAULT_SETTINGS.laundryNama) {
  if (!members || members.length === 0) {
    showToast('Tidak ada data member untuk diexport!', 'warn');
    return;
  }
  const XLSXLib = await ensureXlsxLoaded();
  const todayStr = getTodayStr();
  const wsData = [
    [storeName.toUpperCase()],
    ['DATA MASTER MEMBER TAP'],
    [`Tanggal Export: ${todayStr}`],
    [],
    ['No', 'RFID ID', 'Nama Member', 'No. Telepon / WA', 'Saldo (Rp)'],
  ];

  let totalSaldo = 0;
  members.forEach((m, idx) => {
    totalSaldo += m.saldo || 0;
    wsData.push([idx + 1, m.rfid_id, m.nama_member, m.no_wa || '-', m.saldo || 0]);
  });
  wsData.push([], ['', '', '', 'TOTAL KESELURUHAN SALDO:', totalSaldo]);

  const wb = XLSXLib.utils.book_new();
  XLSXLib.utils.book_append_sheet(wb, safeAoaToSheet(XLSXLib, wsData), 'Data Member');
  downloadWorkbook(XLSXLib, wb, `Data-Member-Tap-${todayStr}.xlsx`);
}
