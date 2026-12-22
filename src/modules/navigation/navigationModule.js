import { EVENTS } from '../../config/constants.js';
import { appState } from '../../core/state.js';
import { byId, qsa } from '../../core/dom.js';
import { eventBus } from '../../core/events.js';

const SCREEN_TITLES = Object.freeze({
  'tab-home': { title: 'Papa Lolo Laundry', subtitle: 'Beranda Operasional' },
  'tab-mesin': { title: 'Mesin & Member', subtitle: 'Self-Service & Tap RFID' },
  'tab-keuangan': { title: 'Keuangan', subtitle: 'Laporan & Pengeluaran' },
  'tab-pengaturan': { title: 'Pengaturan', subtitle: 'Toko, Printer & Sistem' },
  'view-pos': { title: 'Transaksi Baru', subtitle: 'Kasir POS' },
  'view-customer': { title: 'Customer', subtitle: 'Data & Tambah Pelanggan' },
  'view-produk': { title: 'Produk & Jasa', subtitle: 'Katalog Layanan & Harga' },
  'view-stok': { title: 'Kelola Stok', subtitle: 'Stok Barang & Restok' },
});

function updateAppBar(screenId, isQuickView) {
  const meta = SCREEN_TITLES[screenId] || SCREEN_TITLES['tab-home'];
  const titleEl = byId('appBarTitle');
  const subEl = byId('appBarSubtitle');
  const btnBack = byId('btnAppBarBack');
  const brandLogoWrap = byId('appBarBrandLogo');

  if (titleEl) titleEl.innerText = meta.title;
  if (subEl) subEl.innerText = meta.subtitle;

  if (btnBack) btnBack.classList.toggle('hidden', !isQuickView);
  if (brandLogoWrap) brandLogoWrap.classList.toggle('hidden', isQuickView);
}

function updateBottomNavHighlight(activeTabId) {
  qsa('[data-bottom-tab]').forEach((btn) => {
    const isActive = btn.dataset.bottomTab === activeTabId;
    const pill = btn.querySelector('.nav-pill');
    const label = btn.querySelector('.nav-label');

    btn.setAttribute('aria-current', isActive ? 'page' : 'false');
    if (pill) {
      pill.className = isActive
        ? 'nav-pill px-4 py-1 rounded-full bg-[#E3F5F4] text-[#0B7D79] transition-colors flex items-center justify-center'
        : 'nav-pill px-4 py-1 rounded-full text-[#7B8E91] transition-colors flex items-center justify-center';
    }
    if (label) {
      label.className = isActive
        ? 'nav-label text-xs font-bold text-[#0D2B2F]'
        : 'nav-label text-xs font-medium text-[#7B8E91]';
    }
  });
}

export function setFabOpen(isOpen) {
  appState.fabOpen = Boolean(isOpen);
  byId('fabBackdrop')?.classList.toggle('open', appState.fabOpen);
  byId('fabMenuList')?.classList.toggle('open', appState.fabOpen);
  byId('btnFabTrigger')?.classList.toggle('open', appState.fabOpen);
  byId('btnFabTrigger')?.setAttribute('aria-expanded', appState.fabOpen ? 'true' : 'false');
}

export function updateFabCartBadge() {
  const totalItems = appState.cart.reduce((acc, item) => acc + (Number(item.qty) || 0), 0);
  const countLabel = Number.isInteger(totalItems) ? String(totalItems) : totalItems.toFixed(1);
  const mainBadge = byId('fabCartBadge');
  const itemBadge = byId('fabTransaksiBadge');

  [mainBadge, itemBadge].forEach((badge) => {
    if (!badge) return;
    if (totalItems > 0) {
      badge.innerText = countLabel;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  });
}

function updateShellVisibility(isQuickView) {
  const bottomNav = byId('bottomNavBar');
  const fabContainer = byId('fabContainer');
  const mainContent = byId('mainAppShell');

  bottomNav?.classList.toggle('hidden', isQuickView);
  fabContainer?.classList.toggle('hidden', isQuickView);

  if (mainContent) {
    mainContent.classList.toggle('pb-android-nav', !isQuickView);
    mainContent.classList.toggle('pb-android-sticky', isQuickView && appState.activeView === 'view-pos');
  }
}

export function switchMainTab(tabId) {
  setFabOpen(false);
  appState.activeView = null;
  appState.activeTab = tabId;

  qsa('.tab-content').forEach((sec) => sec.classList.add('hidden'));
  byId(tabId)?.classList.remove('hidden');

  updateAppBar(tabId, false);
  updateBottomNavHighlight(tabId);
  updateShellVisibility(false);

  window.scrollTo({ top: 0, behavior: 'instant' });
  eventBus.emit(EVENTS.TAB_CHANGED, tabId);
}

export function openQuickView(viewId) {
  setFabOpen(false);
  appState.activeView = viewId;

  qsa('.tab-content').forEach((sec) => sec.classList.add('hidden'));
  byId(viewId)?.classList.remove('hidden');

  updateAppBar(viewId, true);
  updateShellVisibility(true);

  window.scrollTo({ top: 0, behavior: 'instant' });
  eventBus.emit(EVENTS.VIEW_CHANGED, viewId);
}

export function closeQuickView() {
  switchMainTab(appState.activeTab || 'tab-home');
}

export function switchSubTab(groupName, subTabId) {
  appState.subTabs[groupName] = subTabId;

  qsa(`[data-subtab-panel="${groupName}"]`).forEach((panel) => {
    panel.classList.toggle('hidden', panel.id !== subTabId);
  });

  qsa(`[data-subtab-group="${groupName}"]`).forEach((btn) => {
    const isActive = btn.dataset.subtabTarget === subTabId;
    btn.className = isActive
      ? 'flex-1 min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold bg-[#0D2B2F] text-white shadow-sm transition'
      : 'flex-1 min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold text-[#4E6366] hover:bg-[#F0EDE5] transition';
  });

  eventBus.emit(EVENTS.TAB_CHANGED, `${appState.activeTab}:${subTabId}`);
}

export function openAccountSheet() {
  byId('modalAkun')?.classList.remove('hidden');
}

export function closeAccountSheet() {
  byId('modalAkun')?.classList.add('hidden');
}

export function initNavigationModule() {
  // Bottom navigation bar
  qsa('[data-bottom-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchMainTab(btn.dataset.bottomTab));
  });

  // Top app bar back button (for Quick Views)
  byId('btnAppBarBack')?.addEventListener('click', closeQuickView);

  // Segmented sub-tabs (Mesin/TopUp & Keuangan)
  qsa('[data-subtab-group]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchSubTab(btn.dataset.subtabGroup, btn.dataset.subtabTarget);
    });
  });

  // X-style circular FAB Speed Dial
  byId('btnFabTrigger')?.addEventListener('click', () => {
    setFabOpen(!appState.fabOpen);
  });
  byId('fabBackdrop')?.addEventListener('click', () => setFabOpen(false));

  qsa('[data-fab-view]').forEach((btn) => {
    btn.addEventListener('click', () => openQuickView(btn.dataset.fabView));
  });

  // Account bottom sheet
  byId('btnOpenAccountSheet')?.addEventListener('click', openAccountSheet);
  byId('btnCloseAccountSheet')?.addEventListener('click', closeAccountSheet);
  byId('modalAkun')?.addEventListener('click', (e) => {
    if (e.target.id === 'modalAkun') closeAccountSheet();
  });

  // Dashboard quick-jump links
  qsa('[data-jump-tab]').forEach((el) => {
    el.addEventListener('click', () => switchMainTab(el.dataset.jumpTab));
  });
  qsa('[data-jump-view]').forEach((el) => {
    el.addEventListener('click', () => openQuickView(el.dataset.jumpView));
  });

  eventBus.on(EVENTS.CART_CHANGED, updateFabCartBadge);
}
