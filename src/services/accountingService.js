/**
 * Single Source of Truth for Daily Financial Reconciliation & Double-Entry Accounting Journal.
 *
 * Accounting Invariants Guaranteed:
 * 1. Historical immutability: Creation-day reports ALWAYS reflect `initial_status_bayar`
 *    and never mutate retroactively when a receivable (PIUTANG) is paid on a later day.
 * 2. Exact cash drawer reconciliation:
 *    `kasFisik === totalTunaiAkhir === penjualanTunai + totalTopup + pelunasanPiutangTunai - pengeluaran`
 *    even when prior-day or same-day receivables are settled via QRIS.
 * 3. Balanced double-entry journal (Total Debit === Total Kredit) with ZERO revenue double-counting:
 *    - Order created PIUTANG : Dr Piutang Usaha / Cr Pendapatan Penjualan
 *    - Piutang settled later : Dr Kas Tunai (or Kas Bank/QRIS) / Cr Piutang Usaha
 */

export function getInitialOrderStatus(order) {
  if (order.initial_status_bayar) return order.initial_status_bayar;
  const wasDeferred =
    order.status_bayar === 'PIUTANG' ||
    Boolean(order.tgl_lunas && order.tgl_transaksi && order.tgl_lunas !== order.tgl_transaksi);
  return wasDeferred ? 'PIUTANG' : 'LUNAS';
}

export function getInitialOrderMethod(order) {
  if (order.initial_metode_bayar) return order.initial_metode_bayar;
  return getInitialOrderStatus(order) === 'PIUTANG' ? 'PIUTANG' : order.metode_bayar || 'TUNAI';
}

/**
 * Computes all daily summary metrics, display rows, and cash reconciliation for a specific date.
 */
export function calculateDailyFinancials({
  tanggal,
  orders = [],
  ledgerEntries = [],
  topups = [],
  expenses = [],
}) {
  const ordersCreatedToday = (orders || []).filter((o) => o.tgl_transaksi === tanggal);
  const orderMapByNota = new Map((orders || []).map((o) => [o.no_nota, o]));

  const settlementsToday = (ledgerEntries || []).filter(
    (entry) => entry.tanggal === tanggal && entry.jenis === 'PELUNASAN_PIUTANG',
  );
  const topupsToday = (topups || []).filter((t) => t.tanggal === tanggal);
  const expensesToday = (expenses || []).filter((ex) => ex.tanggal === tanggal);

  let pendapatanPenjualan = 0;
  let penjualanTunai = 0;
  let penjualanQris = 0;
  let piutangBaru = 0;

  let pembayaranPiutang = 0;
  let pelunasanPiutangTunai = 0;
  let pelunasanPiutangQris = 0;

  let totalTopup = 0;
  const pengeluaran = expensesToday.reduce((acc, ex) => acc + (Number(ex.total) || 0), 0);

  const displayRows = [];

  // 1. Orders created on target date (reflecting IMMUTABLE creation-day status)
  ordersCreatedToday.forEach((order) => {
    const val = Number(order.total) || 0;
    const initStatus = getInitialOrderStatus(order);
    const initMethod = getInitialOrderMethod(order);
    const kasir = order.kasir || 'Admin';

    pendapatanPenjualan += val;

    if (initStatus === 'PIUTANG') {
      piutangBaru += val;
    } else if (initMethod === 'QRIS') {
      penjualanQris += val;
    } else {
      penjualanTunai += val;
    }

    const isStillUnpaid = order.status_bayar === 'PIUTANG';
    let badgeType = 'LUNAS_TUNAI';
    let statusMetodeText = `LUNAS (${initMethod})`;
    if (initStatus === 'PIUTANG') {
      badgeType = isStillUnpaid ? 'PIUTANG' : 'PIUTANG_SUDAH_LUNAS';
      statusMetodeText = isStillUnpaid ? 'PIUTANG' : `PIUTANG (Lunas ${order.tgl_lunas || ''})`.trim();
    } else if (initMethod === 'QRIS') {
      badgeType = 'LUNAS_QRIS';
    }

    displayRows.push({
      rowType: 'ORDER_CREATED',
      no_nota: order.no_nota,
      nama_pelanggan: order.nama_pelanggan,
      jenis: 'Order Jasa/Barang',
      badgeType,
      status_metode: statusMetodeText,
      total: val,
      subtotal: order.subtotal !== undefined ? order.subtotal : val,
      diskon: order.diskon || 0,
      tgl_transaksi: order.tgl_transaksi,
      tgl_selesai: order.tgl_selesai || '-',
      jam_selesai: order.jam_selesai || '',
      items: order.items || [],
      status_bayar: order.status_bayar,
      initial_status_bayar: initStatus,
      metode_bayar: initMethod,
      kasir,
      deletable: true,
    });
  });

  // 2. Receivable settlements received on target date (from immutable paymentLedger)
  settlementsToday.forEach((entry) => {
    const val = Number(entry.jumlah) || 0;
    const metode = entry.metode_bayar || 'TUNAI';
    const order = orderMapByNota.get(entry.no_nota);

    pembayaranPiutang += val;
    if (metode === 'QRIS') {
      pelunasanPiutangQris += val;
    } else {
      pelunasanPiutangTunai += val;
    }

    displayRows.push({
      rowType: 'PIUTANG_SETTLEMENT',
      payment_id: entry.id,
      no_nota: entry.no_nota,
      nama_pelanggan: entry.nama_pelanggan || order?.nama_pelanggan || '-',
      jenis: 'Pelunasan Piutang',
      badgeType: metode === 'QRIS' ? 'PELUNASAN_QRIS' : 'PELUNASAN_TUNAI',
      status_metode: `PELUNASAN (${metode})`,
      total: val,
      subtotal: order?.subtotal !== undefined ? order.subtotal : val,
      diskon: order?.diskon || 0,
      tgl_transaksi: order?.tgl_transaksi || tanggal,
      tgl_lunas: entry.tanggal,
      tgl_selesai: order?.tgl_selesai || '-',
      jam_selesai: order?.jam_selesai || '',
      items: order?.items || [{ nama: `Pelunasan Piutang ${entry.no_nota}`, qty: 1, harga: val }],
      status_bayar: 'LUNAS',
      metode_bayar: metode,
      kasir: entry.kasir || order?.kasir_lunas || 'Admin',
      deletable: false,
    });
  });

  // 3. Member top-ups received on target date (always cash inflow)
  topupsToday.forEach((tp) => {
    const val = Number(tp.jumlah) || 0;
    totalTopup += val;
    const userTp = tp.user || 'Admin';

    displayRows.push({
      rowType: 'TOPUP',
      topup_id: tp.id,
      no_nota: `TOPUP-${tp.id}`,
      nama_pelanggan: `Member: ${tp.nama_member}`,
      jenis: 'Top Up / Pendaftaran Tap',
      badgeType: 'TOPUP_TUNAI',
      status_metode: 'LUNAS (TUNAI)',
      total: val,
      subtotal: val,
      diskon: 0,
      tgl_transaksi: tp.tanggal || tanggal,
      tgl_selesai: '-',
      jam_selesai: '',
      items: [{ nama: 'Top Up Saldo Member Tap', qty: 1, harga: val }],
      status_bayar: 'LUNAS',
      metode_bayar: 'TUNAI',
      kasir: userTp,
      deletable: true,
    });
  });

  // 4. Unified cash & QRIS totals (mathematically identical across all views!)
  const totalPenerimaanTunaiOrder = penjualanTunai + pelunasanPiutangTunai;
  const totalQrisMasuk = penjualanQris + pelunasanPiutangQris;
  const totalOmsetGabungan = pendapatanPenjualan + totalTopup + pembayaranPiutang;

  // Identity: totalOmsetGabungan - piutangBaru - totalQrisMasuk - pengeluaran
  //        === penjualanTunai + pelunasanPiutangTunai + totalTopup - pengeluaran
  const totalTunaiAkhir = totalOmsetGabungan - piutangBaru - totalQrisMasuk - pengeluaran;
  const kasFisik = totalPenerimaanTunaiOrder + totalTopup - pengeluaran;

  return {
    tanggal,
    displayRows,
    expensesToday,
    summary: {
      totalOmsetHariIni: pendapatanPenjualan,
      omsetTunaiHariIni: totalPenerimaanTunaiOrder,
      omsetQrisHariIni: totalQrisMasuk,
      piutangDibuatHariIni: piutangBaru,
      nilaiTunaiBersih: kasFisik,
      // Cash drawer breakdown fields
      pendapatanPenjualan,
      penjualanTunai,
      penjualanQris,
      totalTopup,
      pembayaranPiutang,
      pelunasanPiutangTunai,
      pelunasanPiutangQris,
      totalOmsetGabungan,
      piutangBaru,
      qris: totalQrisMasuk,
      pengeluaran,
      totalTunaiAkhir,
    },
  };
}

/**
 * Generates strictly balanced Double-Entry Journal lines for a specific date.
 * - Order LUNAS (TUNAI)  : Dr Kas Tunai / Cr Pendapatan Penjualan
 * - Order LUNAS (QRIS)   : Dr Kas Bank/QRIS / Cr Pendapatan Penjualan
 * - Order PIUTANG        : Dr Piutang Usaha / Cr Pendapatan Penjualan
 * - Pelunasan Piutang    : Dr Kas Tunai (or QRIS) / Cr Piutang Usaha   (NO double-counted revenue!)
 * - Top Up Member        : Dr Kas Tunai / Cr Pendapatan Top Up Member
 * - Pengeluaran          : Dr Persediaan / Beban Operasional / Cr Kas Tunai (Keluar)
 */
export function buildDailyJournalEntries({
  tanggal,
  orders = [],
  ledgerEntries = [],
  topups = [],
  expenses = [],
}) {
  const entries = [];

  const ordersCreatedToday = (orders || []).filter((o) => o.tgl_transaksi === tanggal);
  const settlementsToday = (ledgerEntries || []).filter(
    (entry) => entry.tanggal === tanggal && entry.jenis === 'PELUNASAN_PIUTANG',
  );
  const topupsToday = (topups || []).filter((t) => t.tanggal === tanggal);
  const expensesToday = (expenses || []).filter((ex) => ex.tanggal === tanggal);

  ordersCreatedToday.forEach((order) => {
    const val = Number(order.total) || 0;
    const initStatus = getInitialOrderStatus(order);
    const initMethod = getInitialOrderMethod(order);
    const actor = order.kasir || 'Admin';

    let debitAccount = `Kas Tunai (${order.nama_pelanggan})`;
    if (initStatus === 'PIUTANG') {
      debitAccount = `Piutang Usaha (${order.nama_pelanggan})`;
    } else if (initMethod === 'QRIS') {
      debitAccount = `Kas Bank / QRIS (${order.nama_pelanggan})`;
    }

    entries.push({
      tanggal,
      bukti: order.no_nota,
      debitAccount,
      creditAccount: `Pendapatan Penjualan (${order.no_nota})`,
      amount: val,
      user: actor,
    });
  });

  settlementsToday.forEach((entry) => {
    const val = Number(entry.jumlah) || 0;
    const metode = entry.metode_bayar || 'TUNAI';
    const debitAccount =
      metode === 'QRIS'
        ? `Kas Bank / QRIS (${entry.nama_pelanggan})`
        : `Kas Tunai (${entry.nama_pelanggan})`;

    entries.push({
      tanggal,
      bukti: `${entry.no_nota} (LUNAS)`,
      debitAccount,
      creditAccount: `Piutang Usaha (${entry.no_nota})`,
      amount: val,
      user: entry.kasir || 'Admin',
    });
  });

  topupsToday.forEach((tp) => {
    const val = Number(tp.jumlah) || 0;
    entries.push({
      tanggal,
      bukti: `TOPUP-${tp.id}`,
      debitAccount: `Kas Tunai (Top Up Member: ${tp.nama_member})`,
      creditAccount: `Pendapatan Top Up (TOPUP-${tp.id})`,
      amount: val,
      user: tp.user || 'Admin',
    });
  });

  expensesToday.forEach((ex) => {
    const val = Number(ex.total) || 0;
    const debitAccount =
      ex.kategori === 'Pembelian Barang'
        ? `Persediaan / Pembelian Stok (${ex.keterangan})`
        : `Beban Operasional (${ex.keterangan})`;

    entries.push({
      tanggal,
      bukti: `EXP-${ex.id}`,
      debitAccount,
      creditAccount: 'Kas Tunai (Keluar)',
      amount: val,
      user: ex.user || 'Admin',
    });
  });

  return entries;
}
