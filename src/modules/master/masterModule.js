import { EVENTS, ROLES } from '../../config/constants.js';
import { apiClient } from '../../data/apiClient.js';
import { appState } from '../../core/state.js';
import { byId, escapeHtml, qsa, restoreFocus } from '../../core/dom.js';
import { customConfirm, customPasswordPrompt, customPrompt, showToast } from '../../core/dialogs.js';
import { eventBus } from '../../core/events.js';
import { formatRp, getTodayStr } from '../../core/formatters.js';
import { ICONS } from '../../core/icons.js';
import { exportMembersExcel } from '../../services/excelService.js';
import { startPosForCustomer } from '../pos/posModule.js';

function isAdmin() {
  return apiClient.auth.getSession()?.role === ROLES.ADMIN;
}

export function toggleProductTypeFields() {
  const tipe = byId('prodTipe')?.value;
  const optMeter = byId('optMeter');
  const divHargaModal = byId('divHargaModal');
  const divStok = byId('divStok');

  if (tipe === 'jasa') {
    optMeter?.classList.remove('hidden');
    divHargaModal?.classList.add('hidden');
    divStok?.classList.add('hidden');
  } else {
    optMeter?.classList.add('hidden');
    divHargaModal?.classList.remove('hidden');
    divStok?.classList.remove('hidden');
  }
}

function updateProductFilterChips() {
  qsa('[data-produk-filter]').forEach((btn) => {
    const active = btn.dataset.produkFilter === appState.productFilter;
    btn.className = active
      ? 'min-h-[44px] px-4 py-2 rounded-full text-xs font-bold bg-[#0D2B2F] text-white shadow-sm transition'
      : 'min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold bg-white border border-[#E6E1D6] text-[#4E6366] hover:bg-[#F0EDE5] transition';
  });
}

async function handleAddProductSubmit(e) {
  e.preventDefault();
  if (!isAdmin()) {
    showToast('Akses ditolak!', 'error');
    return;
  }

  await apiClient.products.add({
    tipe: byId('prodTipe').value,
    nama: byId('prodNama').value.trim(),
    satuan: byId('prodSatuan').value,
    harga_beli: parseFloat(byId('prodHargaBeli').value || 0) || 0,
    harga_jual: parseFloat(byId('prodHargaJual').value || 0) || 0,
    stok: parseInt(byId('prodStok').value || 0, 10) || 0,
  });

  showToast('Produk/Jasa berhasil disimpan!', 'success');
  byId('formProduk')?.reset();
  toggleProductTypeFields();
  eventBus.emit(EVENTS.PRODUCT_CHANGED);
  restoreFocus('#prodNama');
}

async function handleAddCustomerSubmit(e) {
  e.preventDefault();
  const nama = byId('custNama').value.trim();
  const noWa = byId('custWa').value.trim();
  const alamat = byId('custAlamat').value.trim();

  if (noWa) {
    const existCust = appState.customers.find((c) => c.no_wa && c.no_wa.trim() === noWa);
    if (existCust) {
      showToast(
        `Nomor WhatsApp "${noWa}" sudah terdaftar atas nama pelanggan "${existCust.nama}".`,
        'warn',
      );
      return;
    }
  }

  const res = await apiClient.customers.add({ nama, no_wa: noWa, alamat });
  if (res.status === 'ERROR') {
    showToast(res.message, 'error');
    return;
  }

  showToast('Customer berhasil disimpan!', 'success');
  byId('formPelanggan')?.reset();
  eventBus.emit(EVENTS.CUSTOMER_CHANGED);
  restoreFocus('#custNama');
}

async function handleAddUserSubmit(e) {
  e.preventDefault();
  if (!isAdmin()) {
    showToast('Akses ditolak!', 'error');
    return;
  }

  const res = await apiClient.auth.addUser({
    username: byId('userBaru').value.trim(),
    password: byId('passBaru').value,
    role: byId('roleBaru').value,
  });

  if (res.status === 'SUCCESS') {
    showToast('Akun user berhasil ditambahkan!', 'success');
    byId('formUser')?.reset();
    eventBus.emit(EVENTS.USER_CHANGED);
    restoreFocus('#userBaru');
  } else {
    showToast(res.message || 'Gagal menambah user.', 'error');
  }
}

export async function loadProductsView() {
  appState.products = (await apiClient.products.list()) || [];
  renderProductsView();
  renderStockView();
}

export function renderProductsView() {
  const container = byId('listProdukMaster');
  if (!container) return;

  const admin = isAdmin();
  const query = (appState.productSearch || '').toLowerCase().trim();
  const filter = appState.productFilter || 'all';

  const rows = appState.products.filter((p) => {
    const matchType = filter === 'all' || p.tipe === filter;
    const matchSearch = !query || String(p.nama || '').toLowerCase().includes(query);
    return matchType && matchSearch;
  });

  if (rows.length === 0) {
    container.innerHTML =
      '<div class="atelier-card-muted p-6 text-center text-sm text-[#7B8E91]">Belum ada data produk atau jasa.</div>';
    return;
  }

  container.innerHTML = rows
    .map((p) => {
      const isBarang = p.tipe === 'barang';
      const badgeCls = isBarang
        ? 'bg-[#FEF4E2] text-[#9A5E0C]'
        : 'bg-[#E3F5F4] text-[#0B7D79]';

      const actions = admin
        ? `<div class="flex flex-wrap gap-2 pt-3 border-t border-[#F0EDE5]">
            <button type="button" data-action="edit-price" data-id="${escapeHtml(p.id)}" data-price="${escapeHtml(p.harga_jual)}"
              class="flex-1 min-h-[44px] px-3 py-2 bg-[#E3F5F4] hover:bg-[#CDECEB] text-[#0B7D79] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5">
              ${ICONS.tag('w-3.5 h-3.5')}
              <span>Harga</span>
            </button>
            ${
              isBarang
                ? `<button type="button" data-action="edit-stock" data-id="${escapeHtml(p.id)}" data-stock="${escapeHtml(p.stok || 0)}"
                    class="flex-1 min-h-[44px] px-3 py-2 bg-[#F0EDE5] hover:bg-[#E6E1D6] text-[#0D2B2F] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5">
                    ${ICONS.box('w-3.5 h-3.5')}
                    <span>Stok</span>
                  </button>`
                : ''
            }
            <button type="button" data-action="delete-product" data-id="${escapeHtml(p.id)}" aria-label="Hapus produk"
              class="min-w-[44px] min-h-[44px] px-3 py-2 bg-[#FDECEB] hover:bg-[#FAD6D3] text-[#C83E31] rounded-xl inline-flex items-center justify-center">
              ${ICONS.trash('w-4 h-4')}
            </button>
          </div>`
        : '';

      return `<article class="atelier-card p-4 space-y-2.5">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <span class="inline-block text-xs font-bold uppercase tracking-wide px-2.5 py-0.5 rounded-full ${badgeCls}">${escapeHtml(p.tipe)} • ${escapeHtml(p.satuan)}</span>
            <h4 class="font-bold text-sm text-[#0D2B2F] mt-1.5">${escapeHtml(p.nama)}</h4>
            ${isBarang ? `<p class="text-xs text-[#7B8E91] mt-0.5">Stok saat ini: <strong class="text-[#0D2B2F] tabular-nums">${escapeHtml(p.stok)} ${escapeHtml(p.satuan)}</strong></p>` : ''}
          </div>
          <div class="font-extrabold text-sm text-[#0B7D79] tabular-nums shrink-0">${formatRp(p.harga_jual)}</div>
        </div>
        ${actions}
      </article>`;
    })
    .join('');
}

export function renderStockView() {
  const container = byId('listStokBarang');
  if (!container) return;

  const admin = isAdmin();
  const query = (appState.stockSearch || '').toLowerCase().trim();
  const barangList = (appState.products || []).filter((p) => p.tipe === 'barang');

  const lowCount = barangList.filter((b) => (Number(b.stok) || 0) <= 5).length;
  const totalUnits = barangList.reduce((acc, b) => acc + (Number(b.stok) || 0), 0);

  if (byId('stokTotalItems')) byId('stokTotalItems').innerText = String(barangList.length);
  if (byId('stokLowCount')) byId('stokLowCount').innerText = String(lowCount);
  if (byId('stokTotalUnits')) byId('stokTotalUnits').innerText = String(totalUnits);

  const filtered = barangList.filter(
    (b) => !query || String(b.nama || '').toLowerCase().includes(query),
  );

  if (filtered.length === 0) {
    container.innerHTML =
      '<div class="atelier-card-muted p-6 text-center text-sm text-[#7B8E91]">Belum ada produk bertipe Barang / Stok Fisik.</div>';
    return;
  }

  container.innerHTML = filtered
    .map((b) => {
      const qty = Number(b.stok) || 0;
      let statusBadge = 'bg-[#E3F5F4] text-[#0B7D79]';
      let statusLabel = 'Stok Aman';
      if (qty <= 0) {
        statusBadge = 'bg-[#FDECEB] text-[#C83E31]';
        statusLabel = 'Stok Habis';
      } else if (qty <= 5) {
        statusBadge = 'bg-[#FEF4E2] text-[#9A5E0C]';
        statusLabel = 'Menipis';
      }

      return `<article class="atelier-card p-4 space-y-3">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <span class="inline-block text-xs font-bold px-2.5 py-0.5 rounded-full ${statusBadge}">${statusLabel}</span>
            <h4 class="font-bold text-sm text-[#0D2B2F] mt-1.5">${escapeHtml(b.nama)}</h4>
            <p class="text-xs text-[#7B8E91] mt-0.5 tabular-nums">Harga jual ${formatRp(b.harga_jual)} / ${escapeHtml(b.satuan)}</p>
          </div>
          <div class="text-right shrink-0">
            <div class="text-xs text-[#7B8E91]">Tersisa</div>
            <div class="text-lg font-black tabular-nums ${qty <= 5 ? 'text-[#C83E31]' : 'text-[#0D2B2F]'}">${escapeHtml(qty)} <span class="text-xs font-semibold text-[#7B8E91]">${escapeHtml(b.satuan)}</span></div>
          </div>
        </div>
        <div class="flex gap-2 pt-2.5 border-t border-[#F0EDE5]">
          <button type="button" data-action="quick-restock"
            data-id="${escapeHtml(b.id)}"
            data-nama="${escapeHtml(b.nama)}"
            data-satuan="${escapeHtml(b.satuan)}"
            class="flex-1 min-h-[44px] px-3 py-2 bg-[#0D2B2F] hover:bg-[#0E9F9A] text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm transition">
            ${ICONS.plus('w-4 h-4')}
            <span>Beli / Restok</span>
          </button>
          ${
            admin
              ? `<button type="button" data-action="edit-stock-direct" data-id="${escapeHtml(b.id)}" data-stock="${escapeHtml(qty)}"
                  class="min-h-[44px] px-3.5 py-2 bg-[#F0EDE5] hover:bg-[#E6E1D6] text-[#0D2B2F] rounded-xl text-xs font-bold inline-flex items-center gap-1.5">
                  ${ICONS.edit('w-3.5 h-3.5')}
                  <span>Set Stok</span>
                </button>`
              : ''
          }
        </div>
      </article>`;
    })
    .join('');
}

function openQuickRestockModal(productId, nama, satuan) {
  byId('restockProductId').value = productId;
  byId('restockNamaBarang').value = nama;
  byId('restockSatuan').value = satuan || 'pcs';
  byId('restockTanggal').value = getTodayStr();
  byId('restockJumlah').value = '';
  byId('restockTotal').value = '';
  byId('modalQuickRestock')?.classList.remove('hidden');
  restoreFocus('#restockJumlah');
}

function closeQuickRestockModal() {
  byId('modalQuickRestock')?.classList.add('hidden');
}

async function handleQuickRestockSubmit(e) {
  e.preventDefault();
  const session = apiClient.auth.getSession();
  const res = await apiClient.expenses.addStockPurchase({
    tanggal: byId('restockTanggal').value || getTodayStr(),
    product_id: byId('restockProductId').value,
    satuan: byId('restockSatuan').value || 'pcs',
    jumlah: parseFloat(byId('restockJumlah').value),
    total: parseFloat(byId('restockTotal').value),
    user: session?.username || 'Admin',
  });

  if (res.status === 'SUCCESS') {
    showToast(res.message || 'Stok berhasil ditambah!', 'success');
    closeQuickRestockModal();
    eventBus.emit(EVENTS.PRODUCT_CHANGED);
    eventBus.emit(EVENTS.EXPENSE_CHANGED);
  } else {
    showToast(res.message || 'Gagal menambah stok.', 'error');
  }
}

export async function loadCustomersView() {
  appState.customers = (await apiClient.customers.list()) || [];
  renderCustomersView();
}

export function renderCustomersView() {
  const container = byId('listCustomerMaster');
  if (!container) return;

  const admin = isAdmin();
  const query = (appState.customerSearch || '').toLowerCase().trim();
  const rows = appState.customers.filter(
    (c) =>
      !query ||
      String(c.nama || '').toLowerCase().includes(query) ||
      String(c.no_wa || '').toLowerCase().includes(query),
  );

  if (rows.length === 0) {
    container.innerHTML =
      '<div class="atelier-card-muted p-6 text-center text-sm text-[#7B8E91]">Belum ada data customer yang cocok.</div>';
    return;
  }

  container.innerHTML = rows
    .map((c) => {
      const initial = String(c.nama || 'C').charAt(0).toUpperCase();
      const btnHapus = admin
        ? `<button type="button" data-action="delete-customer" data-id="${escapeHtml(c.id)}" aria-label="Hapus customer"
            class="min-w-[44px] min-h-[44px] px-3 py-2 bg-[#FDECEB] hover:bg-[#FAD6D3] text-[#C83E31] rounded-xl inline-flex items-center justify-center">
            ${ICONS.trash('w-4 h-4')}
          </button>`
        : '';

      return `<article class="atelier-card p-4 space-y-3">
        <div class="flex items-start gap-3">
          <div class="w-10 h-10 rounded-full bg-[#E3F5F4] text-[#0B7D79] font-extrabold text-sm flex items-center justify-center shrink-0">${escapeHtml(initial)}</div>
          <div class="min-w-0">
            <h4 class="font-bold text-sm text-[#0D2B2F] truncate">${escapeHtml(c.nama)}</h4>
            <p class="text-xs text-[#4E6366] mt-0.5 inline-flex items-center gap-1.5">${ICONS.phone('w-3.5 h-3.5 text-[#0E9F9A]')}<span>${escapeHtml(c.no_wa || 'Tanpa No. WA')}</span></p>
            ${c.alamat && c.alamat !== '-' ? `<p class="text-xs text-[#7B8E91] mt-0.5 flex items-center gap-1.5 truncate">${ICONS.pin('w-3.5 h-3.5 shrink-0')}<span class="truncate">${escapeHtml(c.alamat)}</span></p>` : ''}
          </div>
        </div>
        <div class="flex gap-2 pt-2.5 border-t border-[#F0EDE5]">
          <button type="button" data-action="pos-for-customer" data-id="${escapeHtml(c.id)}"
            class="flex-1 min-h-[44px] px-3 py-2 bg-[#0D2B2F] hover:bg-[#0E9F9A] text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 shadow-sm transition">
            ${ICONS.cart('w-4 h-4')}
            <span>Buat Transaksi</span>
          </button>
          ${btnHapus}
        </div>
      </article>`;
    })
    .join('');
}

export async function loadMembersList() {
  const admin = isAdmin();
  appState.members = (await apiClient.members.list()) || [];
  const container = byId('listMemberMaster');
  if (!container) return;

  if (appState.members.length === 0) {
    container.innerHTML =
      '<div class="atelier-card-muted p-5 text-center text-sm text-[#7B8E91]">Belum ada member tap terdaftar.</div>';
    return;
  }

  container.innerHTML = appState.members
    .map((m) => {
      const btnHapus = admin
        ? `<button type="button" data-action="delete-member" data-rfid="${escapeHtml(m.rfid_id)}" aria-label="Hapus member"
            class="min-w-[44px] min-h-[44px] px-3 py-2 bg-[#FDECEB] hover:bg-[#FAD6D3] text-[#C83E31] rounded-xl inline-flex items-center justify-center">
            ${ICONS.trash('w-4 h-4')}
          </button>`
        : '';

      return `<article class="atelier-card p-3.5 flex items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="font-mono text-xs text-[#7B8E91]">${escapeHtml(m.rfid_id)}</div>
          <h4 class="font-bold text-sm text-[#0D2B2F] truncate">${escapeHtml(m.nama_member)}</h4>
          <div class="text-xs font-extrabold text-[#0B7D79] tabular-nums mt-0.5">${formatRp(m.saldo)}</div>
        </div>
        ${btnHapus}
      </article>`;
    })
    .join('');
}

export async function loadUsersList() {
  const admin = isAdmin();
  appState.users = (await apiClient.auth.listUsers()) || [];
  const container = byId('listUserMaster');
  if (!container) return;

  if (appState.users.length === 0) {
    container.innerHTML =
      '<div class="atelier-card-muted p-4 text-center text-sm text-[#7B8E91]">Belum ada akun user.</div>';
    return;
  }

  container.innerHTML = appState.users
    .map((u) => {
      const btnHapus =
        admin && u.username !== 'admin'
          ? `<button type="button" data-action="delete-user" data-username="${escapeHtml(u.username)}" aria-label="Hapus user"
              class="min-w-[44px] min-h-[44px] px-3 py-2 bg-[#FDECEB] hover:bg-[#FAD6D3] text-[#C83E31] rounded-xl inline-flex items-center justify-center">
              ${ICONS.trash('w-4 h-4')}
            </button>`
          : '';

      return `<article class="bg-[#FAF9F6] border border-[#E6E1D6] rounded-2xl p-3 flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="font-bold text-sm text-[#0D2B2F] truncate">${escapeHtml(u.username)}</div>
          <div class="flex items-center gap-1.5 flex-wrap mt-0.5">
            <span class="inline-block text-xs uppercase font-bold text-[#0B7D79]">${escapeHtml(u.role)}</span>
            ${u.mustChangePassword ? '<span class="px-2 py-0.5 rounded-full bg-[#FEF4E2] text-[#9A5E0C] text-xs font-bold">Wajib Ganti</span>' : ''}
          </div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button type="button" data-action="edit-user-pass" data-username="${escapeHtml(u.username)}"
            class="min-h-[44px] px-3 py-2 bg-white border border-[#DFD9CC] text-[#0D2B2F] rounded-xl text-xs font-bold inline-flex items-center gap-1.5">
            ${ICONS.key('w-3.5 h-3.5')}
            <span>Reset Pass</span>
          </button>
          ${btnHapus}
        </div>
      </article>`;
    })
    .join('');
}

export function initMasterModule() {
  byId('prodTipe')?.addEventListener('change', toggleProductTypeFields);
  byId('formProduk')?.addEventListener('submit', handleAddProductSubmit);
  byId('formPelanggan')?.addEventListener('submit', handleAddCustomerSubmit);
  byId('formUser')?.addEventListener('submit', handleAddUserSubmit);

  byId('searchProdukInput')?.addEventListener('input', (e) => {
    appState.productSearch = e.target.value;
    renderProductsView();
  });

  qsa('[data-produk-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.productFilter = btn.dataset.produkFilter;
      updateProductFilterChips();
      renderProductsView();
    });
  });

  byId('searchCustomerInput')?.addEventListener('input', (e) => {
    appState.customerSearch = e.target.value;
    renderCustomersView();
  });

  byId('searchStokInput')?.addEventListener('input', (e) => {
    appState.stockSearch = e.target.value;
    renderStockView();
  });

  byId('formQuickRestock')?.addEventListener('submit', handleQuickRestockSubmit);
  byId('btnBatalQuickRestock')?.addEventListener('click', closeQuickRestockModal);

  byId('btnExportMember')?.addEventListener('click', async () => {
    try {
      const settings = await apiClient.settings.getSettings();
      await exportMembersExcel(appState.members, settings.laundryNama);
    } catch (err) {
      showToast(`Gagal export member: ${err.message}`, 'error');
    }
  });

  // Products cards delegation
  byId('listProdukMaster')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn || !isAdmin()) return;
    const { action, id } = btn.dataset;

    if (action === 'edit-price') {
      customPrompt('Masukkan Harga Jual Baru (Rp):', btn.dataset.price, async (newHarga) => {
        if (newHarga === null || newHarga === '') return;
        const val = parseFloat(newHarga);
        if (Number.isNaN(val) || val < 0) {
          showToast('Harga tidak valid!', 'error');
          return;
        }
        const res = await apiClient.products.updatePrice(id, val);
        showToast(res.message || 'Harga berhasil diperbarui!', 'success');
        eventBus.emit(EVENTS.PRODUCT_CHANGED);
      });
    } else if (action === 'edit-stock') {
      customPrompt('Masukkan jumlah stok baru:', btn.dataset.stock, async (newStok) => {
        if (newStok === null || newStok === '') return;
        await apiClient.products.updateStock(id, parseInt(newStok, 10));
        showToast('Stok berhasil diperbarui!', 'success');
        eventBus.emit(EVENTS.PRODUCT_CHANGED);
      });
    } else if (action === 'delete-product') {
      customConfirm('Yakin hapus produk/jasa ini?', async () => {
        await apiClient.products.remove(id);
        showToast('Produk/jasa dihapus.', 'success');
        eventBus.emit(EVENTS.PRODUCT_CHANGED);
      });
    }
  });

  // Stock cards delegation
  byId('listStokBarang')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const { action, id } = btn.dataset;

    if (action === 'quick-restock') {
      openQuickRestockModal(id, btn.dataset.nama, btn.dataset.satuan);
    } else if (action === 'edit-stock-direct' && isAdmin()) {
      customPrompt('Masukkan jumlah stok baru:', btn.dataset.stock, async (newStok) => {
        if (newStok === null || newStok === '') return;
        await apiClient.products.updateStock(id, parseInt(newStok, 10));
        showToast('Stok diperbarui!', 'success');
        eventBus.emit(EVENTS.PRODUCT_CHANGED);
      });
    }
  });

  // Customer cards delegation
  byId('listCustomerMaster')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'pos-for-customer') {
      startPosForCustomer(btn.dataset.id);
    } else if (btn.dataset.action === 'delete-customer' && isAdmin()) {
      customConfirm('Yakin hapus customer ini?', async () => {
        await apiClient.customers.remove(btn.dataset.id);
        showToast('Customer dihapus.', 'success');
        eventBus.emit(EVENTS.CUSTOMER_CHANGED);
      });
    }
  });

  // Member cards delegation
  byId('listMemberMaster')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="delete-member"]');
    if (!btn || !isAdmin()) return;
    customConfirm('Yakin hapus member ini?', async () => {
      await apiClient.members.removeMember(btn.dataset.rfid);
      showToast('Member dihapus.', 'success');
      eventBus.emit(EVENTS.MEMBER_CHANGED);
    });
  });

  // User cards delegation
  byId('listUserMaster')?.addEventListener('click', (e) => {
    if (!isAdmin()) return;
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const username = btn.dataset.username;

    if (btn.dataset.action === 'delete-user') {
      customConfirm(`Yakin hapus user ${username}?`, async () => {
        const res = await apiClient.auth.deleteUser(username);
        if (res.status === 'SUCCESS') {
          showToast('User dihapus.', 'success');
          eventBus.emit(EVENTS.USER_CHANGED);
        } else {
          showToast(res.message || 'Gagal menghapus user.', 'error');
        }
      });
    } else if (btn.dataset.action === 'edit-user-pass') {
      customPasswordPrompt(
        `Reset Password: ${username}`,
        'Masukkan password baru (min. 8 karakter, huruf besar, huruf kecil, & angka). User akan diminta mengganti password saat login berikutnya.',
        async (newPass) => {
          if (!newPass) return;
          const res = await apiClient.auth.updatePassword({
            username,
            newPassword: newPass,
            isAdminReset: true,
          });
          if (res.status === 'SUCCESS') {
            showToast(`Password ${username} berhasil direset!`, 'success');
            eventBus.emit(EVENTS.USER_CHANGED);
          } else {
            showToast(res.message || 'Password tidak memenuhi syarat keamanan.', 'error');
          }
        },
      );
    }
  });

  updateProductFilterChips();
  eventBus.on(EVENTS.PRODUCT_CHANGED, loadProductsView);
  eventBus.on(EVENTS.CUSTOMER_CHANGED, loadCustomersView);
  eventBus.on(EVENTS.MEMBER_CHANGED, loadMembersList);
  eventBus.on(EVENTS.USER_CHANGED, () => {
    if (isAdmin()) loadUsersList();
  });
}
