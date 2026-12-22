import { EVENTS, ROLES } from './config/constants.js';
import { apiClient } from './data/apiClient.js';
import { appState } from './core/state.js';
import { byId, restoreFocus } from './core/dom.js';
import { eventBus } from './core/events.js';
import { getCurrentYear, getCurrentYearMonth, getTodayStr } from './core/formatters.js';
import { ensureXlsxLoaded } from './services/excelService.js';
import { refreshLogoUI } from './services/receiptService.js';
import { checkSession, initAuthModule } from './modules/auth/authModule.js';
import {
  initNavigationModule,
  setFabOpen,
  switchMainTab,
  switchSubTab,
  updateFabCartBadge,
} from './modules/navigation/navigationModule.js';
import { initPosModule, refreshHomeTab, refreshPosView } from './modules/pos/posModule.js';
import {
  initMachinesModule,
  loadAllMachineLogs,
  loadMachineStatus,
  recordRfidTapLog,
  startMachinePolling,
  stopMachinePolling,
} from './modules/machines/machinesModule.js';
import { checkTapMember, initTopupModule } from './modules/topup/topupModule.js';
import { initExpensesModule, refreshExpensesTab } from './modules/expenses/expensesModule.js';
import {
  initMasterModule,
  loadCustomersView,
  loadMembersList,
  loadProductsView,
  loadUsersList,
  toggleProductTypeFields,
} from './modules/master/masterModule.js';
import { initReportsModule, loadAllReports, loadDailyReport } from './modules/reports/reportsModule.js';
import { initSettingsModule, loadSecurityAuditLogs, loadSettingsForm } from './modules/settings/settingsModule.js';

function initializeDefaultDates() {
  const todayStr = getTodayStr();
  const currentYearMonth = getCurrentYearMonth();
  const currentYear = getCurrentYear();

  const dateFields = [
    'topupTanggalTopup',
    'regTanggal',
    'lapTanggal',
    'mesinLapTanggal',
    'posTglTerima',
    'posTglSelesai',
    'expTglBarang',
    'expTglLain',
    'restockTanggal',
  ];
  dateFields.forEach((id) => {
    const el = byId(id);
    if (el) el.value = todayStr;
  });

  if (byId('posJamSelesai')) byId('posJamSelesai').value = '15:00';
  if (byId('expFilterBulan')) byId('expFilterBulan').value = currentYearMonth;
  if (byId('lapBulanInput')) byId('lapBulanInput').value = currentYearMonth;
  if (byId('lapTahunInput')) byId('lapTahunInput').value = currentYear;
}

function startRfidPolling() {
  stopRfidPolling();
  appState.timers.rfidPoll = setInterval(async () => {
    if (appState.activeView || appState.activeTab !== 'tab-mesin') return;
    try {
      const data = await apiClient.machines.getLatestRfid();
      if (data.rfid_id && data.rfid_id !== appState.lastProcessedRfid) {
        appState.lastProcessedRfid = data.rfid_id;
        if (appState.subTabs.mesin === 'sub-mesin-topup') {
          const inputEl = byId('topupRfid');
          if (inputEl) {
            inputEl.value = data.rfid_id;
            await checkTapMember();
          }
        } else {
          await recordRfidTapLog(data.rfid_id);
        }
      }
    } catch {
      // Ignore polling error when hardware bridge is absent
    }
  }, 1000);
}

function stopRfidPolling() {
  if (appState.timers.rfidPoll) {
    clearInterval(appState.timers.rfidPoll);
    appState.timers.rfidPoll = null;
  }
}

async function handleTabChanged(target) {
  const session = apiClient.auth.getSession();
  const isAdmin = session?.role === ROLES.ADMIN;

  if (target === 'tab-home') {
    await refreshHomeTab();
  } else if (target === 'tab-mesin' || target === 'tab-mesin:sub-mesin-monitor') {
    appState.lastProcessedRfid = '';
    const tglEl = byId('mesinLapTanggal');
    if (tglEl && !tglEl.value) tglEl.value = getTodayStr();
    await Promise.all([loadMachineStatus(), loadAllMachineLogs()]);
  } else if (target === 'tab-mesin:sub-mesin-topup') {
    appState.lastProcessedRfid = '';
    await loadMembersList();
    restoreFocus('#topupRfid');
  } else if (target === 'tab-keuangan' || target === 'tab-keuangan:sub-keuangan-harian') {
    await loadDailyReport();
  } else if (target === 'tab-keuangan:sub-keuangan-pengeluaran') {
    await refreshExpensesTab();
  } else if (target === 'tab-keuangan:sub-keuangan-rekap') {
    await loadAllReports();
  } else if (target === 'tab-pengaturan') {
    const tasks = [loadSettingsForm(), refreshLogoUI()];
    if (isAdmin) {
      tasks.push(loadUsersList(), loadSecurityAuditLogs());
    }
    await Promise.all(tasks);
  }
}

async function handleViewChanged(viewId) {
  if (viewId === 'view-pos') {
    await refreshPosView();
  } else if (viewId === 'view-customer') {
    await loadCustomersView();
  } else if (viewId === 'view-produk') {
    toggleProductTypeFields();
    await loadProductsView();
  } else if (viewId === 'view-stok') {
    await loadProductsView();
  }
}

async function initAuthenticatedApp() {
  ensureXlsxLoaded().catch(() => {});
  initializeDefaultDates();
  toggleProductTypeFields();

  switchSubTab('mesin', 'sub-mesin-monitor');
  switchSubTab('keuangan', 'sub-keuangan-harian');
  switchMainTab('tab-home');
  updateFabCartBadge();

  const session = apiClient.auth.getSession();
  const initialLoads = [
    refreshLogoUI(),
    loadSettingsForm(),
    refreshHomeTab(),
    loadProductsView(),
    loadCustomersView(),
    loadMembersList(),
    loadMachineStatus(),
    loadAllMachineLogs(),
  ];
  if (session?.role === ROLES.ADMIN) {
    initialLoads.push(loadUsersList(), loadSecurityAuditLogs());
  }
  await Promise.all(initialLoads);

  startMachinePolling();
  startRfidPolling();
}

function teardownAuthenticatedApp() {
  setFabOpen(false);
  stopMachinePolling();
  stopRfidPolling();
}

function bootstrap() {
  initNavigationModule();
  initAuthModule();
  initPosModule();
  initMachinesModule();
  initTopupModule();
  initExpensesModule();
  initMasterModule();
  initReportsModule();
  initSettingsModule();

  eventBus.on(EVENTS.TAB_CHANGED, handleTabChanged);
  eventBus.on(EVENTS.VIEW_CHANGED, handleViewChanged);
  eventBus.on(EVENTS.AUTH_LOGIN, initAuthenticatedApp);
  eventBus.on(EVENTS.AUTH_LOGOUT, teardownAuthenticatedApp);

  checkSession();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
