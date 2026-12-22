import { EVENTS, PAYMENT_METHODS, PAYMENT_STATUS } from '../../config/constants.js';
import { apiClient } from '../../data/apiClient.js';
import { appState } from '../../core/state.js';
import { byId, escapeHtml, qsa, restoreFocus } from '../../core/dom.js';
import { customConfirm, customPrompt, showToast } from '../../core/dialogs.js';
import { eventBus } from '../../core/events.js';
import { formatRp, getTodayStr } from '../../core/formatters.js';
import { ICONS } from '../../core/icons.js';
import { calculateDailyFinancials } from '../../services/accountingService.js';
import { getNextShortNotaCandidate, isShortNota, recordShortNota } from '../../services/notaService.js';
import { closeReceiptPreview, openReceiptPreview, printPhysicalReceipt } from '../../services/receiptService.js';
import { openQuickView } from '../navigation/navigationModule.js';
import { addOrderToKiloanQueue, initKiloanQueueModule, renderKiloanQueue } from './kiloanQueueModule.js';

export async function loadHomeDashboardSummary() {
  const tgl = getTodayStr();
  const [ordersToday, ledgerToday, topupsToday, allExpenses, allPiutang] = await Promise.all([
    apiClient.orders.listByDate(tgl),
    apiClient.orders.listLedgerByDate(tgl),
    apiClient.members.listTopupsByDate(tgl),
    apiClient.expenses.list(),
    apiClient.orders.listPiutang(),
  ]);

  const { summary } = calculateDailyFinancials({
    tanggal: tgl,
    orders: ordersToday,
    ledgerEntries: ledgerToday,
    topups: topupsToday,
    expenses: allExpenses,
  });

  const totalPiutangAktif = (allPiutang || []).reduce((acc, p) => acc + (Number(p.total) || 0), 0);

  if (byId('homeOmsetToday')) byId('homeOmsetToday').innerText = formatRp(summary.totalOmsetHariIni);
  if (byId('homeKasToday')) byId('homeKasToday').innerText = formatRp(summary.nilaiTunaiBersih);
  if (byId('homePiutangTotal')) byId('homePiutangTotal').innerText = formatRp(totalPiutangAktif);
  if (byId('homePiutangCount')) byId('homePiutangCount').innerText = String((allPiutang || []).length);
}

function updatePosFilterChips() {
  qsa('[data-pos-filter]').forEach((btn) => {
    const isActive = btn.dataset.posFilter === appState.posFilter;
    btn.className = isActive
      ? 'min-h-[44px] px-4 py-2 rounded-full text-xs font-bold bg-[#0D2B2F] text-white shadow-sm transition'
      : 'min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold bg-white border border-[#E6E1D6] text-[#4E6366] hover:bg-[#F0EDE5] transition';
  });
}

export async function loadProductsGrid() {
  const data = await apiClient.products.list();
  appState.products = data || [];
  renderProductsGrid();
}

export function renderProductsGrid() {
  const grid = byId('gridProduk');
  if (!grid) return;

  const query = (appState.posSearch || '').toLowerCase().trim();
  const filter = appState.posFilter || 'all';

  const filtered = (appState.products || []).filter((p) => {
    const matchType = filter === 'all' || p.tipe === filter;
    const matchSearch = !query || String(p.nama || '').toLowerCase().includes(query);
    return matchType && matchSearch;
  });

  if (filtered.length === 0) {
    grid.innerHTML =
      '<div class="col-span-2 sm:col-span-3 atelier-card-muted p-6 text-center text-sm text-[#7B8E91]">Tidak ada produk atau layanan yang cocok.</div>';
    return;
  }

  grid.innerHTML = filtered
    .map((p) => {
      const inCart = appState.cart.find((c) => String(c.id) === String(p.id));
      const qtyInCart = inCart ? inCart.qty : 0;
      const isOutOfStock = p.tipe === 'barang' && (Number(p.stok) || 0) <= 0;

      const badgeClass =
        p.tipe === 'jasa'
          ? 'bg-[#E3F5F4] text-[#0B7D79]'
          : 'bg-[#FEF4E2] text-[#9A5E0C]';
      const stokInfo =
        p.tipe === 'barang'
          ? `<div class="text-xs font-medium mt-1 ${isOutOfStock ? 'text-[#D94E3F] font-bold' : 'text-[#7B8E91]'}">Stok ${escapeHtml(p.stok)} ${escapeHtml(p.satuan)}</div>`
          : `<div class="text-xs text-[#7B8E91] mt-1">Per ${escapeHtml(p.satuan)}</div>`;

      const rightIndicator =
        qtyInCart > 0
          ? `<span class="inline-flex items-center justify-center min-w-[28px] h-7 px-2 rounded-full bg-[#0E9F9A] text-white text-xs font-extrabold tabular-nums shadow-sm">${escapeHtml(qtyInCart)}</span>`
          : `<span class="w-7 h-7 rounded-full bg-[#F0EDE5] text-[#0D2B2F] inline-flex items-center justify-center">${ICONS.plus('w-3.5 h-3.5')}</span>`;

      return `<button type="button" data-action="add-to-cart" data-id="${escapeHtml(p.id)}" ${isOutOfStock ? 'disabled' : ''}
        class="text-left min-h-[126px] p-3.5 rounded-[20px] border transition flex flex-col justify-between ${
          qtyInCart > 0
            ? 'bg-[#F2FBFA] border-[#0E9F9A] ring-1 ring-[#0E9F9A] shadow-sm'
            : isOutOfStock
              ? 'bg-[#F0EDE5] border-[#E6E1D6] opacity-60 cursor-not-allowed'
              : 'bg-white border-[#E6E1D6] hover:border-[#0E9F9A] active:scale-[0.98] shadow-[0_2px_8px_rgba(13,43,47,0.04)]'
        }">
        <div class="w-full">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-bold uppercase tracking-wide px-2.5 py-0.5 rounded-full ${badgeClass}">${escapeHtml(p.tipe)}</span>
            ${rightIndicator}
          </div>
          <h4 class="font-bold text-sm text-[#0D2B2F] mt-2.5 leading-snug">${escapeHtml(p.nama)}</h4>
          ${stokInfo}
        </div>
        <p class="font-extrabold text-[#0D2B2F] text-sm mt-3 tabular-nums">${formatRp(p.harga_jual)}</p>
      </button>`;
    })
    .join('');
}

export async function loadCustomerSelect() {
  const data = await apiClient.customers.list();
  appState.customers = data || [];
  const select = byId('posSelectPelanggan');
  if (!select) return;

  const prevValue = select.value;
  const options = [
    '<option value="">-- Pilih Pelanggan --</option>',
    ...appState.customers.map(
      (c) =>
        `<option value="${escapeHtml(c.id)}">${escapeHtml(c.nama)}${c.no_wa ? ` (${escapeHtml(c.no_wa)})` : ''}</option>`,
    ),
    '<option value="MANUAL">➕ Input Pelanggan Manual</option>',
  ];
  select.innerHTML = options.join('');
  if (prevValue) select.value = prevValue;
}

function handleCustomerSelectChange() {
  const val = byId('posSelectPelanggan')?.value || '';
  const inputNama = byId('posNamaPelanggan');
  const inputWa = byId('posNoWa');
  if (!inputNama || !inputWa) return;

  if (val === 'MANUAL') {
    inputNama.value = '';
    inputWa.value = '';
    inputNama.removeAttribute('readonly');
    inputWa.removeAttribute('readonly');
    restoreFocus('#posNamaPelanggan');
  } else if (val !== '') {
    const cust = appState.customers.find((c) => String(c.id) === String(val));
    if (cust) {
      inputNama.value = cust.nama;
      inputWa.value = cust.no_wa || '';
      inputNama.setAttribute('readonly', true);
      inputWa.setAttribute('readonly', true);
    }
  } else {
    inputNama.value = '';
    inputWa.value = '';
    inputNama.removeAttribute('readonly');
    inputWa.removeAttribute('readonly');
  }
}

export async function startPosForCustomer(customerId) {
  await loadCustomerSelect();
  openQuickView('view-pos');
  const select = byId('posSelectPelanggan');
  if (select) {
    select.value = String(customerId);
    handleCustomerSelectChange();
  }
  showToast('Pelanggan dipilih untuk transaksi baru.', 'success');
}

function addToCart(productId) {
  const prod = appState.products.find((p) => String(p.id) === String(productId));
  if (!prod) return;

  const exist = appState.cart.find((c) => String(c.id) === String(productId));
  const currentQty = exist ? exist.qty : 0;

  if (prod.tipe === 'barang') {
    if (prod.stok <= 0) {
      showToast('Stok habis!', 'error');
      return;
    }
    if (currentQty + 1 > prod.stok) {
      showToast('Stok tidak mencukupi!', 'error');
      return;
    }
  }

  if (exist) {
    exist.qty = Math.round((exist.qty + 1) * 10) / 10;
  } else {
    appState.cart.push({
      id: prod.id,
      nama: prod.nama,
      harga: prod.harga_jual,
      qty: 1,
      tipe: prod.tipe,
      satuan: prod.satuan,
    });
  }
  renderCart();
  renderProductsGrid();
}

function stepCartQty(index, delta) {
  const item = appState.cart[index];
  if (!item) return;
  const next = Math.round((item.qty + delta) * 10) / 10;
  if (next <= 0) {
    removeFromCart(index);
    return;
  }
  updateCartQty(index, next);
}

function updateCartQty(index, rawValue) {
  const item = appState.cart[index];
  if (!item) return;

  let val = parseFloat(rawValue);
  if (Number.isNaN(val) || val <= 0) val = 1;

  const prod = appState.products.find((p) => String(p.id) === String(item.id));
  if (prod && prod.tipe === 'barang' && val > prod.stok) {
    showToast('Stok fisik tidak mencukupi!', 'error');
    val = prod.stok;
  }

  item.qty = val;
  renderCart();
  renderProductsGrid();
}

function removeFromCart(index) {
  appState.cart.splice(index, 1);
  renderCart();
  renderProductsGrid();
}

function updateCartTotals() {
  const subtotal = appState.cart.reduce((acc, item) => acc + item.harga * item.qty, 0);
  const diskon = parseFloat(byId('posDiskon')?.value || 0) || 0;
  const total = Math.max(0, subtotal - diskon);
  const totalQty = appState.cart.reduce((acc, item) => acc + (Number(item.qty) || 0), 0);
  const qtyText = Number.isInteger(totalQty) ? String(totalQty) : totalQty.toFixed(1);

  if (byId('posSubtotal')) byId('posSubtotal').innerText = formatRp(subtotal);
  if (byId('posTotal')) byId('posTotal').innerText = formatRp(total);
  if (byId('stickyCartCount')) byId('stickyCartCount').innerText = `${qtyText} item`;
  if (byId('stickyCartTotal')) byId('stickyCartTotal').innerText = formatRp(total);

  const btnCheckout = byId('btnOpenCheckoutSheet');
  if (btnCheckout) {
    btnCheckout.disabled = appState.cart.length === 0;
    btnCheckout.classList.toggle('opacity-50', appState.cart.length === 0);
  }

  eventBus.emit(EVENTS.CART_CHANGED, { totalQty, total });
}

export function renderCart() {
  const listEl = byId('cartItems');
  if (!listEl) return;

  if (appState.cart.length === 0) {
    listEl.innerHTML =
      '<div class="atelier-card-muted p-4 text-center text-sm text-[#7B8E91]">Keranjang masih kosong</div>';
    updateCartTotals();
    return;
  }

  listEl.innerHTML = appState.cart
    .map((item, i) => {
      const sub = item.harga * item.qty;
      return `<div class="p-3.5 rounded-2xl border border-[#E6E1D6] bg-[#FAF9F6] flex flex-col gap-2.5">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="font-bold text-sm text-[#0D2B2F] truncate">${escapeHtml(item.nama)}</div>
            <div class="text-xs text-[#7B8E91] tabular-nums">${formatRp(item.harga)} / ${escapeHtml(item.satuan || 'unit')}</div>
          </div>
          <div class="font-extrabold text-sm text-[#0B7D79] tabular-nums shrink-0">${formatRp(sub)}</div>
        </div>
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-1.5">
            <button type="button" data-action="cart-dec" data-index="${i}" aria-label="Kurangi"
              class="w-11 h-11 rounded-xl bg-white border border-[#DFD9CC] inline-flex items-center justify-center text-[#0D2B2F] active:bg-[#F0EDE5]">
              ${ICONS.minus('w-4 h-4')}
            </button>
            <input type="number" step="0.1" min="0.1" inputmode="decimal" value="${escapeHtml(item.qty)}"
              data-action="cart-qty" data-index="${i}"
              class="w-16 h-11 atelier-input text-center rounded-xl font-bold text-sm tabular-nums">
            <button type="button" data-action="cart-inc" data-index="${i}" aria-label="Tambah"
              class="w-11 h-11 rounded-xl bg-white border border-[#DFD9CC] inline-flex items-center justify-center text-[#0D2B2F] active:bg-[#F0EDE5]">
              ${ICONS.plus('w-4 h-4')}
            </button>
          </div>
          <button type="button" data-action="cart-remove" data-index="${i}" aria-label="Hapus item"
            class="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-[#FDECEB] text-[#C83E31] font-bold text-xs inline-flex items-center justify-center gap-1.5">
            ${ICONS.trash('w-4 h-4')}
            <span>Hapus</span>
          </button>
        </div>
      </div>`;
    })
    .join('');

  updateCartTotals();
}

function openCheckoutSheet() {
  if (appState.cart.length === 0) {
    showToast('Pilih minimal 1 layanan atau produk dulu!', 'warn');
    return;
  }
  renderCart();
  byId('modalCheckoutPos')?.classList.remove('hidden');
}

function closeCheckoutSheet() {
  byId('modalCheckoutPos')?.classList.add('hidden');
}

function openPaymentModal(nama, wa) {
  const subtotal = appState.cart.reduce((acc, item) => acc + item.harga * item.qty, 0);
  const diskon = parseFloat(byId('posDiskon')?.value || 0) || 0;
  const session = apiClient.auth.getSession();

  appState.pendingOrderData = {
    no_nota_baru: getNextShortNotaCandidate(),
    nama_pelanggan: nama,
    no_wa: wa,
    tgl_transaksi: byId('posTglTerima')?.value || getTodayStr(),
    tgl_selesai: byId('posTglSelesai')?.value || '',
    jam_selesai: byId('posJamSelesai')?.value || '',
    items: JSON.parse(JSON.stringify(appState.cart)),
    subtotal,
    diskon,
    total: Math.max(0, subtotal - diskon),
    kasir: session?.username || 'Admin',
  };

  closeCheckoutSheet();
  byId('pilihanBayarContainer')?.classList.remove('hidden');
  byId('pilihanLunasContainer')?.classList.add('hidden');
  byId('formUangBayarContainer')?.classList.add('hidden');
  byId('modalPembayaran')?.classList.remove('hidden');
}

function resetPaymentModal() {
  byId('modalPembayaran')?.classList.add('hidden');
  byId('pilihanBayarContainer')?.classList.remove('hidden');
  byId('pilihanLunasContainer')?.classList.add('hidden');
  byId('formUangBayarContainer')?.classList.add('hidden');
  appState.pendingOrderData = null;
}

function triggerProcessTransaction() {
  const nama = byId('posNamaPelanggan')?.value.trim() || '';
  const wa = byId('posNoWa')?.value.trim() || '';
  const selectVal = byId('posSelectPelanggan')?.value || '';

  if (!nama) {
    showToast('Silakan pilih atau isi nama pelanggan!', 'warn');
    return;
  }
  if (appState.cart.length === 0) {
    showToast('Keranjang belanja kosong!', 'error');
    return;
  }

  if (selectVal === 'MANUAL') {
    customConfirm(
      'Apakah Anda mau menyimpan data pelanggan ini ke database?',
      () => {
        if (wa) {
          const existCust = appState.customers.find((c) => c.no_wa && c.no_wa.trim() === wa);
          if (existCust) {
            showToast(
              `Nomor WhatsApp "${wa}" sudah terdaftar atas nama pelanggan "${existCust.nama}".`,
              'warn',
            );
            openPaymentModal(nama, wa);
            return;
          }
        }
        customPrompt(
          'Masukkan Alamat Pelanggan:',
          '-',
          async (alamatBaru) => {
            await apiClient.customers.add({ nama, no_wa: wa, alamat: alamatBaru || '-' });
            eventBus.emit(EVENTS.CUSTOMER_CHANGED);
            openPaymentModal(nama, wa);
          },
          () => openPaymentModal(nama, wa),
        );
      },
      () => openPaymentModal(nama, wa),
    );
    return;
  }

  openPaymentModal(nama, wa);
}

function choosePaymentStatus(status) {
  if (status === PAYMENT_STATUS.PIUTANG) {
    customConfirm('Proses transaksi ini sebagai Piutang?', () => {
      byId('modalPembayaran')?.classList.add('hidden');
      finalizeTransaction(PAYMENT_STATUS.PIUTANG, PAYMENT_METHODS.PIUTANG);
    });
  } else if (status === PAYMENT_STATUS.LUNAS) {
    byId('pilihanBayarContainer')?.classList.add('hidden');
    byId('pilihanLunasContainer')?.classList.remove('hidden');
  }
}

function choosePaidMethod(method) {
  if (method === PAYMENT_METHODS.QRIS) {
    byId('modalPembayaran')?.classList.add('hidden');
    finalizeTransaction(PAYMENT_STATUS.LUNAS, PAYMENT_METHODS.QRIS);
  } else if (method === PAYMENT_METHODS.TUNAI) {
    byId('pilihanLunasContainer')?.classList.add('hidden');
    byId('formUangBayarContainer')?.classList.remove('hidden');
    byId('txtTotalTagihanModal').innerText = formatRp(appState.pendingOrderData?.total || 0);
    byId('inputUangBayar').value = '';
    byId('infoKembalianContainer')?.classList.add('hidden');
    byId('btnCetakLunas')?.classList.add('hidden');
    restoreFocus('#inputUangBayar');
  }
}

function calculateCashChange() {
  const totalTagihan = appState.pendingOrderData?.total || 0;
  const uangBayar = parseFloat(byId('inputUangBayar')?.value || 0) || 0;
  const infoContainer = byId('infoKembalianContainer');
  const txtInfo = byId('txtInfoKembalian');
  const btnCetak = byId('btnCetakLunas');

  if (uangBayar >= totalTagihan) {
    const selisih = uangBayar - totalTagihan;
    infoContainer?.classList.remove('hidden');
    btnCetak?.classList.remove('hidden');
    if (txtInfo) {
      txtInfo.innerHTML =
        selisih === 0
          ? '<span class="text-blue-600 font-bold">Uang Pas</span>'
          : `Kembalian: <span class="text-emerald-600 font-black text-base">${formatRp(selisih)}</span>`;
    }
  } else {
    infoContainer?.classList.add('hidden');
    btnCetak?.classList.add('hidden');
  }
}

async function finalizeTransaction(statusBayar, metodeBayar) {
  if (!appState.pendingOrderData) return;

  const payload = {
    ...appState.pendingOrderData,
    status_bayar: statusBayar,
    metode_bayar: metodeBayar || PAYMENT_METHODS.TUNAI,
  };
  const candidateNota = payload.no_nota_baru || getNextShortNotaCandidate();
  const snapshotItems = JSON.parse(JSON.stringify(payload.items || []));

  try {
    const data = await apiClient.orders.processOrder(payload);
    if (data.status !== 'SUCCESS') {
      showToast(`Gagal memproses transaksi: ${data.message || 'Terjadi kesalahan.'}`, 'error');
      return;
    }

    const finalOrder = { ...(data.order || {}) };
    if (!isShortNota(finalOrder.no_nota)) finalOrder.no_nota = candidateNota;
    if (!Array.isArray(finalOrder.items) || finalOrder.items.length === 0) finalOrder.items = snapshotItems;
    if (!finalOrder.nama_pelanggan) finalOrder.nama_pelanggan = payload.nama_pelanggan;

    recordShortNota(finalOrder.no_nota);
    resetPaymentModal();

    await openReceiptPreview(finalOrder);
    addOrderToKiloanQueue(finalOrder);

    appState.cart = [];
    if (byId('posDiskon')) byId('posDiskon').value = 0;
    renderCart();
    renderProductsGrid();

    if (byId('posSelectPelanggan')) byId('posSelectPelanggan').value = '';
    handleCustomerSelectChange();

    const todayStr = getTodayStr();
    if (byId('posTglTerima')) byId('posTglTerima').value = todayStr;
    if (byId('posTglSelesai')) byId('posTglSelesai').value = todayStr;

    eventBus.emit(EVENTS.ORDER_CHANGED);
    eventBus.emit(EVENTS.PRODUCT_CHANGED);
  } catch (err) {
    showToast(`Gagal memproses transaksi: ${err.message}`, 'error');
  }
}

export async function loadActivePiutang() {
  const rows = await apiClient.orders.listPiutang();
  const container = byId('listPiutangKasir');
  const badge = byId('lblCountPiutang');
  if (badge) badge.innerText = `${(rows || []).length} Aktif`;
  if (!container) return;

  if (!rows || rows.length === 0) {
    container.innerHTML =
      '<div class="atelier-card-muted p-6 text-center text-sm text-[#7B8E91]">Tidak ada piutang aktif saat ini.</div>';
    return;
  }

  container.innerHTML = rows
    .map((r) => {
      recordShortNota(r.no_nota);
      return `<article class="atelier-card p-4 space-y-3 border-l-4 border-l-[#D94E3F]">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <span class="font-mono text-xs font-bold px-2.5 py-0.5 rounded-lg bg-[#FDECEB] text-[#C83E31]">${escapeHtml(r.no_nota)}</span>
              <span class="text-xs text-[#7B8E91] tabular-nums">${escapeHtml(r.tgl_transaksi)}</span>
            </div>
            <h4 class="font-bold text-sm text-[#0D2B2F] mt-1.5 truncate">${escapeHtml(r.nama_pelanggan)}</h4>
          </div>
          <div class="text-right shrink-0">
            <div class="text-xs text-[#7B8E91]">Tagihan</div>
            <div class="font-extrabold text-sm text-[#C83E31] tabular-nums">${formatRp(r.total)}</div>
          </div>
        </div>
        <button type="button" data-action="open-lunasi"
          data-nota="${escapeHtml(r.no_nota)}"
          data-nama="${escapeHtml(r.nama_pelanggan)}"
          data-total="${escapeHtml(r.total || 0)}"
          class="w-full min-h-[44px] px-4 py-2.5 bg-[#0D2B2F] hover:bg-[#0E9F9A] text-white font-bold rounded-xl text-xs inline-flex items-center justify-center gap-2 shadow-sm transition">
          ${ICONS.wallet('w-4 h-4')}
          <span>Lunasi Piutang</span>
        </button>
      </article>`;
    })
    .join('');
}

function openSettlePiutangModal(noNota, namaPelanggan, totalTagihan) {
  appState.pendingPiutangNota = noNota;
  byId('txtPiutangNota').innerText = `${noNota} - ${namaPelanggan}`;
  byId('txtPiutangTotal').innerText = formatRp(totalTagihan);
  byId('modalLunasiPiutang')?.classList.remove('hidden');
}

function closeSettlePiutangModal() {
  appState.pendingPiutangNota = null;
  byId('modalLunasiPiutang')?.classList.add('hidden');
  restoreFocus();
}

async function processSettlePiutang(metodeLunas) {
  const noNota = appState.pendingPiutangNota;
  if (!noNota) return;
  const session = apiClient.auth.getSession();

  const data = await apiClient.orders.updateStatus({
    no_nota: noNota,
    status_bayar: PAYMENT_STATUS.LUNAS,
    metode_bayar: metodeLunas,
    tgl_lunas: getTodayStr(),
    kasir_lunas: session?.username || 'Admin',
  });

  closeSettlePiutangModal();
  if (data.status === 'SUCCESS') {
    showToast(`Piutang nota ${noNota} berhasil dilunasi via ${metodeLunas}!`, 'success');
    eventBus.emit(EVENTS.ORDER_CHANGED);
  } else {
    showToast(data.message || 'Gagal melunasi piutang.', 'error');
  }
}

export async function refreshHomeTab() {
  await Promise.all([loadHomeDashboardSummary(), loadActivePiutang()]);
  renderKiloanQueue();
}

export async function refreshPosView() {
  const todayStr = getTodayStr();
  if (byId('posTglTerima') && !byId('posTglTerima').value) byId('posTglTerima').value = todayStr;
  if (byId('posTglSelesai') && !byId('posTglSelesai').value) byId('posTglSelesai').value = todayStr;
  updatePosFilterChips();
  await Promise.all([loadProductsGrid(), loadCustomerSelect()]);
  renderCart();
}

export function initPosModule() {
  initKiloanQueueModule();

  // POS Search & Filter pills
  byId('posSearchInput')?.addEventListener('input', (e) => {
    appState.posSearch = e.target.value;
    renderProductsGrid();
  });

  qsa('[data-pos-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.posFilter = btn.dataset.posFilter;
      updatePosFilterChips();
      renderProductsGrid();
    });
  });

  // Product grid click delegation
  byId('gridProduk')?.addEventListener('click', (e) => {
    const card = e.target.closest('[data-action="add-to-cart"]');
    if (!card || card.disabled) return;
    addToCart(card.dataset.id);
  });

  // Sticky cart bar & Checkout sheet
  byId('btnOpenCheckoutSheet')?.addEventListener('click', openCheckoutSheet);
  byId('btnCloseCheckoutSheet')?.addEventListener('click', closeCheckoutSheet);
  byId('modalCheckoutPos')?.addEventListener('click', (e) => {
    if (e.target.id === 'modalCheckoutPos') closeCheckoutSheet();
  });

  // Cart interactions
  byId('cartItems')?.addEventListener('change', (e) => {
    const input = e.target.closest('[data-action="cart-qty"]');
    if (!input) return;
    updateCartQty(parseInt(input.dataset.index, 10), input.value);
  });

  byId('cartItems')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const idx = parseInt(btn.dataset.index, 10);
    if (btn.dataset.action === 'cart-remove') removeFromCart(idx);
    else if (btn.dataset.action === 'cart-inc') stepCartQty(idx, 1);
    else if (btn.dataset.action === 'cart-dec') stepCartQty(idx, -1);
  });

  byId('posSelectPelanggan')?.addEventListener('change', handleCustomerSelectChange);
  byId('posDiskon')?.addEventListener('input', updateCartTotals);
  byId('btnProsesTransaksi')?.addEventListener('click', triggerProcessTransaction);

  // Payment modal buttons
  byId('btnStatusLunas')?.addEventListener('click', () => choosePaymentStatus(PAYMENT_STATUS.LUNAS));
  byId('btnStatusPiutang')?.addEventListener('click', () => choosePaymentStatus(PAYMENT_STATUS.PIUTANG));
  byId('btnMetodeTunai')?.addEventListener('click', () => choosePaidMethod(PAYMENT_METHODS.TUNAI));
  byId('btnMetodeQris')?.addEventListener('click', () => choosePaidMethod(PAYMENT_METHODS.QRIS));
  byId('inputUangBayar')?.addEventListener('input', calculateCashChange);
  byId('btnCetakLunas')?.addEventListener('click', () =>
    finalizeTransaction(PAYMENT_STATUS.LUNAS, PAYMENT_METHODS.TUNAI),
  );
  qsa('[data-action="cancel-payment"]').forEach((btn) => {
    btn.addEventListener('click', resetPaymentModal);
  });

  // Piutang cards & modal
  byId('listPiutangKasir')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="open-lunasi"]');
    if (!btn) return;
    openSettlePiutangModal(btn.dataset.nota, btn.dataset.nama, Number(btn.dataset.total));
  });
  byId('btnLunasiTunai')?.addEventListener('click', () => processSettlePiutang(PAYMENT_METHODS.TUNAI));
  byId('btnLunasiQris')?.addEventListener('click', () => processSettlePiutang(PAYMENT_METHODS.QRIS));
  byId('btnBatalLunasi')?.addEventListener('click', closeSettlePiutangModal);

  // Receipt modal
  byId('btnCetakFisik')?.addEventListener('click', printPhysicalReceipt);
  byId('btnTutupStruk')?.addEventListener('click', closeReceiptPreview);

  // Cross-module reactivity
  eventBus.on(EVENTS.PRODUCT_CHANGED, loadProductsGrid);
  eventBus.on(EVENTS.CUSTOMER_CHANGED, loadCustomerSelect);
  eventBus.on(EVENTS.ORDER_CHANGED, () => {
    loadActivePiutang();
    loadHomeDashboardSummary();
    renderKiloanQueue();
  });
  eventBus.on(EVENTS.EXPENSE_CHANGED, loadHomeDashboardSummary);
  eventBus.on(EVENTS.TOPUP_CHANGED, loadHomeDashboardSummary);
}
