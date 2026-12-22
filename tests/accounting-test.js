import { createDefaultDB, StorageAdapter } from '../src/data/storage/storageAdapter.js';
import { createAuditRepository } from '../src/data/repositories/auditRepository.js';
import { createOrderRepository } from '../src/data/repositories/orderRepository.js';
import { createMemberRepository } from '../src/data/repositories/memberRepository.js';
import { createExpenseRepository } from '../src/data/repositories/expenseRepository.js';
import { createQueueRepository } from '../src/data/repositories/queueRepository.js';
import { buildDailyJournalEntries, calculateDailyFinancials } from '../src/services/accountingService.js';

class InMemoryStorageAdapter extends StorageAdapter {
  constructor() {
    super();
    this.db = createDefaultDB();
  }
  read() {
    return JSON.parse(JSON.stringify(this.db));
  }
  write(nextDb) {
    this.db = JSON.parse(JSON.stringify(nextDb));
    return { ok: true };
  }
}

function createHarness() {
  const storage = new InMemoryStorageAdapter();
  const audit = createAuditRepository(storage);
  const mockAuth = {
    assertAuthorized() {
      return { username: 'tester_admin', role: 'admin' };
    },
  };
  return {
    storage,
    orders: createOrderRepository(storage, mockAuth, audit),
    members: createMemberRepository(storage, mockAuth, audit),
    expenses: createExpenseRepository(storage, mockAuth, audit),
    queue: createQueueRepository(storage),
  };
}

function assertEqual(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

const TESTS = [
  {
    name: '1. Immutability laporan historis saat piutang dilunasi di hari berbeda',
    async run() {
      const h = createHarness();
      await h.orders.processOrder({
        no_nota_baru: 'AA-1',
        nama_pelanggan: 'Budi',
        tgl_transaksi: '2026-12-01',
        items: [{ id: 1, nama: 'Cuci Kering Lipat', qty: 5, harga: 10000, tipe: 'jasa', satuan: 'kg' }],
        subtotal: 50000,
        diskon: 0,
        total: 50000,
        status_bayar: 'PIUTANG',
        metode_bayar: 'PIUTANG',
      });

      const settleRes = await h.orders.updateStatus({
        no_nota: 'AA-1',
        status_bayar: 'LUNAS',
        metode_bayar: 'TUNAI',
        tgl_lunas: '2026-12-05',
      });
      assertEqual(settleRes.status, 'SUCCESS', 'settlement status');

      const db = h.storage.read();
      const day1 = calculateDailyFinancials({
        tanggal: '2026-12-01',
        orders: db.orders,
        ledgerEntries: db.paymentLedger,
      }).summary;
      const day5 = calculateDailyFinancials({
        tanggal: '2026-12-05',
        orders: db.orders,
        ledgerEntries: db.paymentLedger,
      }).summary;

      // Day 1 MUST stay immutable (still PIUTANG, 0 cash received on day 1)
      assertEqual(day1.pendapatanPenjualan, 50000, 'Day 1 revenue');
      assertEqual(day1.piutangBaru, 50000, 'Day 1 new receivable');
      assertEqual(day1.nilaiTunaiBersih, 0, 'Day 1 cash physical');
      assertEqual(day1.totalTunaiAkhir, 0, 'Day 1 cash net');

      // Day 5 records settlement inflow
      assertEqual(day5.pendapatanPenjualan, 0, 'Day 5 new sales');
      assertEqual(day5.pembayaranPiutang, 50000, 'Day 5 receivable settled');
      assertEqual(day5.nilaiTunaiBersih, 50000, 'Day 5 cash physical');
      assertEqual(day5.totalTunaiAkhir, 50000, 'Day 5 cash net');
    },
  },
  {
    name: '2. Pelunasan piutang via QRIS tidak menggelembungkan Kas Fisik',
    async run() {
      const h = createHarness();
      await h.orders.processOrder({
        no_nota_baru: 'AA-2',
        nama_pelanggan: 'Siti',
        tgl_transaksi: '2026-12-02',
        items: [{ id: 2, nama: 'Cuci Setrika', qty: 7.5, harga: 10000, tipe: 'jasa', satuan: 'kg' }],
        subtotal: 75000,
        diskon: 0,
        total: 75000,
        status_bayar: 'PIUTANG',
      });

      await h.orders.updateStatus({
        no_nota: 'AA-2',
        status_bayar: 'LUNAS',
        metode_bayar: 'QRIS',
        tgl_lunas: '2026-12-06',
      });

      const db = h.storage.read();
      const day6 = calculateDailyFinancials({
        tanggal: '2026-12-06',
        orders: db.orders,
        ledgerEntries: db.paymentLedger,
      }).summary;

      assertEqual(day6.pembayaranPiutang, 75000, 'Day 6 piutang settled');
      assertEqual(day6.omsetQrisHariIni, 75000, 'Day 6 QRIS total');
      assertEqual(day6.qris, 75000, 'Day 6 QRIS deduction');
      assertEqual(day6.nilaiTunaiBersih, 0, 'Day 6 cash physical must be 0');
      assertEqual(day6.totalTunaiAkhir, 0, 'Day 6 cash net must match physical');
    },
  },
  {
    name: '3. Piutang dibuat & dilunasi di hari yang SAMA (Tunai & QRIS)',
    async run() {
      const h = createHarness();
      await h.orders.processOrder({
        no_nota_baru: 'AA-3',
        nama_pelanggan: 'Andi',
        tgl_transaksi: '2026-12-07',
        total: 30000,
        subtotal: 30000,
        status_bayar: 'PIUTANG',
      });
      await h.orders.processOrder({
        no_nota_baru: 'AA-4',
        nama_pelanggan: 'Dina',
        tgl_transaksi: '2026-12-07',
        total: 20000,
        subtotal: 20000,
        status_bayar: 'PIUTANG',
      });

      await h.orders.updateStatus({ no_nota: 'AA-3', status_bayar: 'LUNAS', metode_bayar: 'QRIS', tgl_lunas: '2026-12-07' });
      await h.orders.updateStatus({ no_nota: 'AA-4', status_bayar: 'LUNAS', metode_bayar: 'TUNAI', tgl_lunas: '2026-12-07' });

      const db = h.storage.read();
      const day7 = calculateDailyFinancials({
        tanggal: '2026-12-07',
        orders: db.orders,
        ledgerEntries: db.paymentLedger,
      }).summary;

      assertEqual(day7.pendapatanPenjualan, 50000, 'Same-day revenue');
      assertEqual(day7.omsetQrisHariIni, 30000, 'Same-day QRIS');
      assertEqual(day7.nilaiTunaiBersih, 20000, 'Same-day physical cash');
      assertEqual(day7.totalTunaiAkhir, 20000, 'Same-day cash formula reconciliation');
    },
  },
  {
    name: '4. Jurnal Double-Entry seimbang & ZERO double-counting pendapatan saat pelunasan',
    async run() {
      const h = createHarness();
      await h.orders.processOrder({
        no_nota_baru: 'AA-10',
        nama_pelanggan: 'Rina',
        tgl_transaksi: '2026-12-01',
        total: 45000,
        subtotal: 45000,
        status_bayar: 'PIUTANG',
      });
      await h.orders.updateStatus({
        no_nota: 'AA-10',
        status_bayar: 'LUNAS',
        metode_bayar: 'QRIS',
        tgl_lunas: '2026-12-04',
      });

      const db = h.storage.read();
      const jDay1 = buildDailyJournalEntries({ tanggal: '2026-12-01', orders: db.orders, ledgerEntries: db.paymentLedger });
      const jDay4 = buildDailyJournalEntries({ tanggal: '2026-12-04', orders: db.orders, ledgerEntries: db.paymentLedger });

      assertEqual(jDay1.length, 1, 'Day 1 journal count');
      assertEqual(jDay1[0].debitAccount.startsWith('Piutang Usaha'), true, 'Day 1 Debit Piutang Usaha');
      assertEqual(jDay1[0].creditAccount.startsWith('Pendapatan Penjualan'), true, 'Day 1 Credit Pendapatan');

      assertEqual(jDay4.length, 1, 'Day 4 journal count');
      assertEqual(jDay4[0].debitAccount.startsWith('Kas Bank / QRIS'), true, 'Day 4 Debit QRIS');
      assertEqual(jDay4[0].creditAccount.startsWith('Piutang Usaha'), true, 'Day 4 Credit Piutang Usaha (NO double revenue!)');
    },
  },
  {
    name: '5. Idempotency guard menolak pelunasan ganda pada nota yang sudah LUNAS',
    async run() {
      const h = createHarness();
      await h.orders.processOrder({
        no_nota_baru: 'AA-11',
        nama_pelanggan: 'Joko',
        tgl_transaksi: '2026-12-08',
        total: 15000,
        subtotal: 15000,
        status_bayar: 'PIUTANG',
      });

      const first = await h.orders.updateStatus({ no_nota: 'AA-11', status_bayar: 'LUNAS', metode_bayar: 'TUNAI', tgl_lunas: '2026-12-09' });
      const second = await h.orders.updateStatus({ no_nota: 'AA-11', status_bayar: 'LUNAS', metode_bayar: 'TUNAI', tgl_lunas: '2026-12-09' });

      assertEqual(first.status, 'SUCCESS', 'first settlement succeeds');
      assertEqual(second.status, 'ERROR', 'duplicate settlement rejected');
      assertEqual(h.storage.read().paymentLedger.length, 1, 'exact 1 ledger entry created');
    },
  },
  {
    name: '6. Atomic Rollback saat hapus order (stok kembali, antrean kiloan & ledger terhapus)',
    async run() {
      const h = createHarness();
      const stockBefore = h.storage.read().products.find((p) => p.id === 3).stok; // 50

      await h.orders.processOrder({
        no_nota_baru: 'AA-20',
        nama_pelanggan: 'Tono',
        tgl_transaksi: '2026-12-10',
        items: [
          { id: 3, nama: 'Detergen Sachet', qty: 4, harga: 2000, tipe: 'barang', satuan: 'pcs' },
          { id: 1, nama: 'Cuci Kering Lipat', qty: 3, harga: 7000, tipe: 'jasa', satuan: 'kg' },
        ],
        subtotal: 29000,
        diskon: 0,
        total: 29000,
        status_bayar: 'LUNAS',
        metode_bayar: 'TUNAI',
      });
      h.queue.addItem({ id: 'KLN-1', no_nota: 'AA-20', nama_pelanggan: 'Tono', service_kg: 'Cuci Kering Lipat (3 kg)', tahap: 'PROSES' });

      assertEqual(h.storage.read().products.find((p) => p.id === 3).stok, stockBefore - 4, 'stock deducted on order');
      assertEqual(h.storage.read().kiloanQueue.length, 1, 'queue added');
      assertEqual(h.storage.read().paymentLedger.length, 1, 'ledger added');

      const delRes = await h.orders.remove('AA-20');
      assertEqual(delRes.status, 'SUCCESS', 'order deleted');

      const after = h.storage.read();
      assertEqual(after.products.find((p) => p.id === 3).stok, stockBefore, 'stock restored atomically');
      assertEqual(after.kiloanQueue.length, 0, 'queue rolled back');
      assertEqual(after.paymentLedger.length, 0, 'ledger rolled back');
    },
  },
  {
    name: '7. Atomic Rollback hapus Top Up + blokir jika saldo member sudah terpakai',
    async run() {
      const h = createHarness();
      await h.members.registerAndTopup({ rfid_id: 'RF-01', nama_member: 'Lina', no_wa: '0812', jumlah: 50000, tanggal: '2026-12-10' });
      const topupId = h.storage.read().topups[0].id;

      // Normal rollback
      const delOk = await h.members.removeTopup(topupId);
      assertEqual(delOk.status, 'SUCCESS', 'topup rollback succeeds');
      assertEqual(h.storage.read().members[0].saldo, 0, 'member saldo reduced back to 0');

      // Insufficient balance protection
      await h.members.topup({ rfid_id: 'RF-01', jumlah: 40000, tanggal: '2026-12-11' });
      const tp2Id = h.storage.read().topups[0].id;
      const dbSpent = h.storage.read();
      dbSpent.members[0].saldo = 15000; // member spent 25000
      h.storage.write(dbSpent);

      const delBlocked = await h.members.removeTopup(tp2Id);
      assertEqual(delBlocked.status, 'ERROR', 'deletion blocked when saldo < topup amount');
      assertEqual(h.storage.read().members[0].saldo, 15000, 'member saldo preserved');
    },
  },
  {
    name: '8. Atomic Rollback hapus Pembelian Stok + blokir jika stok sudah terjual',
    async run() {
      const h = createHarness();
      // Initial stock of product 3 is 50
      await h.expenses.addStockPurchase({ tanggal: '2026-12-12', product_id: 3, satuan: 'pcs', jumlah: 10, total: 10000 });
      assertEqual(h.storage.read().products.find((p) => p.id === 3).stok, 60, 'stock incremented to 60');

      const expId1 = h.storage.read().expenses[0].id;
      const delOk = await h.expenses.remove(expId1);
      assertEqual(delOk.status, 'SUCCESS', 'stock purchase rollback succeeds');
      assertEqual(h.storage.read().products.find((p) => p.id === 3).stok, 50, 'stock rolled back to 50');

      // Buy 10 again -> stock 60, then sell 55 -> stock 5, then try to delete the 10-pcs purchase -> MUST BLOCK
      await h.expenses.addStockPurchase({ tanggal: '2026-12-12', product_id: 3, satuan: 'pcs', jumlah: 10, total: 10000 });
      const expId2 = h.storage.read().expenses[0].id;
      const dbLow = h.storage.read();
      dbLow.products.find((p) => p.id === 3).stok = 5;
      h.storage.write(dbLow);

      const delBlocked = await h.expenses.remove(expId2);
      assertEqual(delBlocked.status, 'ERROR', 'expense deletion blocked when stock < purchase qty');
      assertEqual(h.storage.read().products.find((p) => p.id === 3).stok, 5, 'stock untouched');
    },
  },
];

async function runAll() {
  const casesEl = document.getElementById('testCases');
  const summaryEl = document.getElementById('testSummary');
  let passed = 0;

  for (const t of TESTS) {
    const div = document.createElement('div');
    try {
      await t.run();
      passed++;
      div.className = 'case pass';
      div.innerHTML = `<strong>PASS</strong> — ${t.name}`;
    } catch (err) {
      div.className = 'case fail';
      div.innerHTML = `<strong>FAIL</strong> — ${t.name}<div class="err">${err.message}</div>`;
    }
    casesEl.appendChild(div);
  }

  const allPassed = passed === TESTS.length;
  summaryEl.className = `summary ${allPassed ? 'pass' : 'fail'}`;
  summaryEl.textContent = allPassed
    ? `SEMUA LULUS: ${passed} / ${TESTS.length} skenario akuntansi & rollback terverifikasi!`
    : `GAGAL: ${passed} / ${TESTS.length} skenario lulus.`;
}

runAll();
