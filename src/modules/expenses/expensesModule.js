import { EVENTS, ROLES } from '../../config/constants.js';
import { apiClient } from '../../data/apiClient.js';
import { appState } from '../../core/state.js';
import { byId, escapeHtml, restoreFocus } from '../../core/dom.js';
import { customConfirm, showToast } from '../../core/dialogs.js';
import { eventBus } from '../../core/events.js';
import { formatRp, getCurrentYearMonth, getTodayStr } from '../../core/formatters.js';
import { ICONS } from '../../core/icons.js';
import { exportExpensesExcel } from '../../services/excelService.js';

export async function loadExpenseProductDropdown() {
  const select = byId('expBarangId');
  if (!select) return;
  const products = await apiClient.products.list();
  const barangOnly = (products || []).filter((p) => p.tipe === 'barang');

  select.innerHTML = [
    '<option value="">-- Pilih Barang --</option>',
    ...barangOnly.map(
      (b) =>
        `<option value="${escapeHtml(b.id)}" data-satuan="${escapeHtml(b.satuan)}">${escapeHtml(b.nama)} (Stok: ${escapeHtml(b.stok)} ${escapeHtml(b.satuan)})</option>`,
    ),
  ].join('');
}

function handleExpenseProductChange() {
  const select = byId('expBarangId');
  if (!select) return;
  const opt = select.options[select.selectedIndex];
  const satuanEl = byId('expSatuanBarang');
  if (satuanEl) {
    satuanEl.value = opt && opt.value ? opt.getAttribute('data-satuan') || 'pcs' : 'pcs';
  }
}

async function handleAddStockExpenseSubmit(e) {
  e.preventDefault();
  const session = apiClient.auth.getSession();
  const res = await apiClient.expenses.addStockPurchase({
    tanggal: byId('expTglBarang').value,
    product_id: byId('expBarangId').value,
    satuan: byId('expSatuanBarang').value,
    jumlah: parseFloat(byId('expJumlahBarang').value),
    total: parseFloat(byId('expTotalBarang').value),
    user: session?.username || 'Admin',
  });

  if (res.status === 'SUCCESS') {
    showToast(res.message, 'success');
    byId('formExpBarang')?.reset();
    byId('expTglBarang').value = getTodayStr();
    eventBus.emit(EVENTS.PRODUCT_CHANGED);
    eventBus.emit(EVENTS.EXPENSE_CHANGED);
    restoreFocus('#expBarangId');
  } else {
    showToast(`Gagal: ${res.message}`, 'error');
  }
}

async function handleAddOperationalExpenseSubmit(e) {
  e.preventDefault();
  const session = apiClient.auth.getSession();
  const res = await apiClient.expenses.addOperationalExpense({
    tanggal: byId('expTglLain').value,
    keterangan: byId('expKetLain').value,
    total: parseFloat(byId('expTotalLain').value),
    user: session?.username || 'Admin',
  });

  showToast(res.message, 'success');
  byId('formExpLain')?.reset();
  byId('expTglLain').value = getTodayStr();
  eventBus.emit(EVENTS.EXPENSE_CHANGED);
  restoreFocus('#expKetLain');
}

export async function loadExpensesTable() {
  const selectedBulan = byId('expFilterBulan')?.value || getCurrentYearMonth();
  const session = apiClient.auth.getSession();
  const isAdmin = session?.role === ROLES.ADMIN;

  const allExpenses = await apiClient.expenses.list();
  appState.expensesFiltered = (allExpenses || []).filter(
    (item) => item.tanggal && item.tanggal.startsWith(selectedBulan),
  );

  const container = byId('listPengeluaran');
  const totalEl = byId('lblTotalPengeluaranBulan');
  if (!container) return;

  if (appState.expensesFiltered.length === 0) {
    container.innerHTML =
      '<div class="atelier-card-muted p-6 text-center text-sm text-[#7B8E91]">Tidak ada pengeluaran pada bulan ini.</div>';
    if (totalEl) totalEl.innerText = formatRp(0);
    return;
  }

  let totalSemua = 0;
  container.innerHTML = appState.expensesFiltered
    .map((item) => {
      totalSemua += Number(item.total) || 0;
      const badge =
        item.kategori === 'Pembelian Barang'
          ? '<span class="px-2.5 py-0.5 bg-[#E3F5F4] text-[#0B7D79] text-xs font-bold rounded-full">Stok Barang</span>'
          : '<span class="px-2.5 py-0.5 bg-[#FEF4E2] text-[#9A5E0C] text-xs font-bold rounded-full">Operasional</span>';
      const qtyText = item.satuan !== '-' ? `${item.jumlah} ${item.satuan}` : '';
      const btnHapus = isAdmin
        ? `<button type="button" data-action="delete-expense" data-id="${escapeHtml(item.id)}" aria-label="Hapus pengeluaran"
            class="min-w-[44px] min-h-[44px] px-3 py-2 bg-[#FDECEB] hover:bg-[#FAD6D3] text-[#C83E31] rounded-xl inline-flex items-center justify-center shrink-0">
            ${ICONS.trash('w-4 h-4')}
          </button>`
        : '';

      return `<article class="atelier-card p-4 flex items-center justify-between gap-3">
        <div class="min-w-0 space-y-1">
          <div class="flex items-center gap-2 flex-wrap">
            ${badge}
            <span class="text-xs text-[#7B8E91] tabular-nums">${escapeHtml(item.tanggal)}</span>
          </div>
          <h4 class="font-bold text-sm text-[#0D2B2F] truncate">${escapeHtml(item.keterangan)}</h4>
          <div class="text-xs text-[#7B8E91]">${qtyText ? `${escapeHtml(qtyText)} • ` : ''}Kasir: ${escapeHtml(item.user || 'Admin')}</div>
          <div class="font-extrabold text-sm text-[#C83E31] tabular-nums">${formatRp(item.total)}</div>
        </div>
        ${btnHapus}
      </article>`;
    })
    .join('');

  if (totalEl) totalEl.innerText = formatRp(totalSemua);
}

function handleDeleteExpense(id) {
  const session = apiClient.auth.getSession();
  if (session?.role !== ROLES.ADMIN) {
    showToast('Akses ditolak!', 'error');
    return;
  }
  customConfirm('Yakin ingin menghapus catatan pengeluaran ini? Jika pembelian stok, stok akan dikurangi kembali.', async () => {
    const res = await apiClient.expenses.remove(id);
    if (res.status === 'SUCCESS') {
      showToast(res.message || 'Catatan pengeluaran dihapus.', 'success');
      eventBus.emit(EVENTS.EXPENSE_CHANGED);
      eventBus.emit(EVENTS.PRODUCT_CHANGED);
    } else {
      showToast(res.message || 'Gagal menghapus catatan pengeluaran.', 'error');
    }
  });
}

export async function refreshExpensesTab() {
  await Promise.all([loadExpenseProductDropdown(), loadExpensesTable()]);
}

export function initExpensesModule() {
  byId('expBarangId')?.addEventListener('change', handleExpenseProductChange);
  byId('formExpBarang')?.addEventListener('submit', handleAddStockExpenseSubmit);
  byId('formExpLain')?.addEventListener('submit', handleAddOperationalExpenseSubmit);
  byId('expFilterBulan')?.addEventListener('change', loadExpensesTable);

  byId('btnExportPengeluaran')?.addEventListener('click', async () => {
    try {
      const bulan = byId('expFilterBulan')?.value || getCurrentYearMonth();
      const settings = await apiClient.settings.getSettings();
      await exportExpensesExcel(appState.expensesFiltered, bulan, settings.laundryNama);
    } catch (err) {
      showToast(`Gagal export Excel: ${err.message}`, 'error');
    }
  });

  byId('listPengeluaran')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="delete-expense"]');
    if (!btn) return;
    handleDeleteExpense(btn.dataset.id);
  });

  eventBus.on(EVENTS.PRODUCT_CHANGED, loadExpenseProductDropdown);
  eventBus.on(EVENTS.EXPENSE_CHANGED, loadExpensesTable);
}
