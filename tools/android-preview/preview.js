const DEVICE_PRESETS = Object.freeze({
  'android-small': {
    label: 'Android Compact (Redmi / Galaxy A)',
    width: 360,
    height: 800,
    isTablet: false,
  },
  'android-standard': {
    label: 'Android Standard (Pixel / Galaxy S)',
    width: 393,
    height: 851,
    isTablet: false,
  },
  'android-large': {
    label: 'Android Large (6.7" Pro/Ultra)',
    width: 412,
    height: 915,
    isTablet: false,
  },
  'android-tablet-8': {
    label: 'Android Tablet 8" (Kasir Mini)',
    width: 600,
    height: 960,
    isTablet: true,
  },
  'android-tablet-10': {
    label: 'Android Tablet 10" (Kasir Meja)',
    width: 800,
    height: 1280,
    isTablet: true,
  },
});

const state = {
  presetKey: 'android-small',
  orientation: 'portrait',
  zoomMode: 'fit',
  navMode: 'gesture',
  showSafeArea: false,
  highlightIssues: false,
  drawerOpen: true,
};

const el = {
  deviceSelect: document.getElementById('deviceSelect'),
  zoomSelect: document.getElementById('zoomSelect'),
  btnRotate: document.getElementById('btnRotate'),
  btnNavMode: document.getElementById('btnNavMode'),
  btnSafeArea: document.getElementById('btnSafeArea'),
  btnReload: document.getElementById('btnReload'),
  btnRunAudit: document.getElementById('btnRunAudit'),
  btnHighlightIssues: document.getElementById('btnHighlightIssues'),
  btnToggleDrawer: document.getElementById('btnToggleDrawer'),
  btnAndroidBack: document.getElementById('btnAndroidBack'),
  workspaceBody: document.getElementById('workspaceBody'),
  stage: document.getElementById('stage'),
  scaleWrapper: document.getElementById('deviceScaleWrapper'),
  chassis: document.getElementById('androidChassis'),
  screen: document.getElementById('androidScreen'),
  navbar: document.getElementById('androidNavbar'),
  safeOverlay: document.getElementById('safeAreaOverlay'),
  deviceMeta: document.getElementById('deviceMeta'),
  statusClock: document.getElementById('androidStatusClock'),
  frame: document.getElementById('androidAppFrame'),
  auditResults: document.getElementById('auditResults'),
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function updateClock() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  if (el.statusClock) el.statusClock.textContent = `${hh}:${mm}`;
}

function getActiveDimensions() {
  const preset = DEVICE_PRESETS[state.presetKey] || DEVICE_PRESETS['android-small'];
  if (state.orientation === 'landscape') {
    return {
      width: preset.height,
      height: preset.width,
      isTablet: preset.isTablet,
      label: preset.label,
    };
  }
  return {
    width: preset.width,
    height: preset.height,
    isTablet: preset.isTablet,
    label: preset.label,
  };
}

function applyScale() {
  const { width, height } = getActiveDimensions();
  const chassisExtraW = 30;
  const chassisExtraH = 30;
  const totalW = width + chassisExtraW;
  const totalH = height + chassisExtraH;

  let scale = 1;
  if (state.zoomMode === 'fit') {
    const stageRect = el.stage.getBoundingClientRect();
    const availW = Math.max(240, stageRect.width - 40);
    const availH = Math.max(240, stageRect.height - 64);
    scale = Math.min(1, availW / totalW, availH / totalH);
  } else {
    scale = parseFloat(state.zoomMode) || 1;
  }

  el.scaleWrapper.style.transform = `scale(${scale.toFixed(3)})`;
  return Math.round(scale * 100);
}

function renderDeviceFrame() {
  const { width, height, isTablet, label } = getActiveDimensions();
  el.chassis.classList.toggle('tablet', isTablet);
  el.screen.style.width = `${width}px`;
  el.screen.style.height = `${height}px`;

  el.navbar.classList.toggle('mode-gesture', state.navMode === 'gesture');
  el.navbar.classList.toggle('mode-buttons', state.navMode === 'buttons');
  el.btnNavMode.textContent = state.navMode === 'gesture' ? '▬ Gesture Bar' : '◁ ○ □ 3-Tombol';
  el.btnSafeArea.classList.toggle('active', state.showSafeArea);
  el.safeOverlay.classList.toggle('visible', state.showSafeArea);
  el.workspaceBody.classList.toggle('drawer-collapsed', !state.drawerOpen);

  const zoomPct = applyScale();
  const orientLabel = state.orientation === 'portrait' ? 'Portrait' : 'Landscape';
  el.deviceMeta.textContent = `${label} • ${width}×${height} dp (${orientLabel}) • Zoom ${zoomPct}%`;
}

function clearFrameHighlights(doc) {
  if (!doc) return;
  const styleEl = doc.getElementById('__android_ux_audit_style');
  if (styleEl) styleEl.remove();
  doc.querySelectorAll('[data-ux-audit]').forEach((node) => {
    node.removeAttribute('data-ux-audit');
  });
}

function injectAuditStyle(doc) {
  let styleEl = doc.getElementById('__android_ux_audit_style');
  if (!styleEl) {
    styleEl = doc.createElement('style');
    styleEl.id = '__android_ux_audit_style';
    styleEl.textContent = `
      [data-ux-audit="small-touch"] {
        outline: 2px dashed #f59e0b !important;
        outline-offset: -1px !important;
      }
      [data-ux-audit="overflow"] {
        outline: 2px solid #f43f5e !important;
        outline-offset: -1px !important;
      }
    `;
    doc.head.appendChild(styleEl);
  }
}

function isVisible(node, win) {
  if (node.closest && node.closest('#fabMenuList:not(.open)')) {
    return false;
  }
  const style = win.getComputedStyle(node);
  if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
    return false;
  }
  const rect = node.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function describeElement(node) {
  const tag = node.tagName.toLowerCase();
  const idPart = node.id ? `#${node.id}` : '';
  const text = (node.innerText || node.getAttribute('placeholder') || node.getAttribute('title') || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 26);
  return `${tag}${idPart}${text ? ` ("${text}")` : ''}`;
}

function runAndroidUiUxAudit() {
  const win = el.frame.contentWindow;
  const doc = el.frame.contentDocument;
  if (!win || !doc || !doc.body) {
    el.auditResults.innerHTML =
      '<div class="audit-card"><p class="audit-desc">Iframe belum siap. Coba klik muat ulang.</p></div>';
    return;
  }

  clearFrameHighlights(doc);
  if (state.highlightIssues) injectAuditStyle(doc);

  const viewportW = doc.documentElement.clientWidth;
  const viewportH = doc.documentElement.clientHeight;
  const loginOverlay = doc.getElementById('loginOverlay');
  const isLoginScreen = loginOverlay && !loginOverlay.classList.contains('hidden');
  const activeTab = doc.querySelector('.tab-content:not(.hidden)');
  const appBarTitle = doc.getElementById('appBarTitle')?.textContent?.trim();
  const fabOpen = doc.getElementById('fabMenuList')?.classList.contains('open');
  const currentScreen = isLoginScreen
    ? 'Landing / Login Screen'
    : `${appBarTitle || 'Layar Aktif'} (${activeTab ? activeTab.id : '-'})${fabOpen ? ' • FAB Terbuka' : ''}`;

  // 1. Horizontal overflow check
  const pageOverflow = doc.documentElement.scrollWidth > viewportW + 1;
  const overflowingEls = [];
  doc.querySelectorAll('body *').forEach((node) => {
    if (!isVisible(node, win)) return;
    const rect = node.getBoundingClientRect();
    if (rect.right > viewportW + 2 && node.closest('.overflow-auto, .overflow-x-auto') === null) {
      overflowingEls.push(describeElement(node));
      if (state.highlightIssues) node.setAttribute('data-ux-audit', 'overflow');
    }
  });

  // 2. Touch target audit (Android Material guideline: min 44px-48dp)
  const interactiveSelector = 'button, a, input:not([type="hidden"]), select, textarea, [data-action="add-to-cart"]';
  const smallTargets = [];
  doc.querySelectorAll(interactiveSelector).forEach((node) => {
    if (!isVisible(node, win)) return;
    if (!isLoginScreen && node.closest('#loginOverlay')) return;
    if (isLoginScreen && !node.closest('#loginOverlay')) return;

    const rect = node.getBoundingClientRect();
    if (rect.height < 42 || rect.width < 42) {
      smallTargets.push(`${describeElement(node)} → ${Math.round(rect.width)}×${Math.round(rect.height)}px`);
      if (state.highlightIssues) node.setAttribute('data-ux-audit', 'small-touch');
    }
  });

  // 3. Small typography audit (< 12px)
  let tinyTextCount = 0;
  doc.querySelectorAll('p, span, td, th, label, button, input, a').forEach((node) => {
    if (!isVisible(node, win)) return;
    if (!isLoginScreen && node.closest('#loginOverlay')) return;
    if (isLoginScreen && !node.closest('#loginOverlay')) return;
    const txt = (node.textContent || '').trim();
    if (!txt) return;
    const size = parseFloat(win.getComputedStyle(node).fontSize);
    if (size > 0 && size < 12) tinyTextCount++;
  });

  // 4. Offline readiness check (CDN dependencies)
  const externalScripts = Array.from(doc.querySelectorAll('script[src]'))
    .map((s) => s.getAttribute('src'))
    .filter((src) => src && /^https?:\/\//i.test(src));

  const overflowStatus = pageOverflow || overflowingEls.length > 0 ? 'fail' : 'pass';
  const touchStatus = smallTargets.length === 0 ? 'pass' : smallTargets.length <= 4 ? 'warn' : 'fail';
  const fontStatus = tinyTextCount === 0 ? 'pass' : tinyTextCount <= 10 ? 'warn' : 'fail';
  const cdnStatus = externalScripts.length === 0 ? 'pass' : 'warn';

  el.auditResults.innerHTML = `
    <div class="audit-card">
      <div class="audit-card-head">
        <span>📱 Layar Terdeteksi</span>
        <span class="badge pass">${viewportW}×${viewportH}</span>
      </div>
      <p class="audit-desc">${escapeHtml(currentScreen)}</p>
    </div>

    <div class="audit-card">
      <div class="audit-card-head">
        <span>↔️ Horizontal Overflow</span>
        <span class="badge ${overflowStatus}">${overflowStatus === 'pass' ? 'AMAN' : `${overflowingEls.length} ISU`}</span>
      </div>
      <p class="audit-desc">${
        overflowStatus === 'pass'
          ? 'Tidak ada elemen yang keluar batas layar Android.'
          : 'Ada elemen melebar melewati viewport layar:'
      }</p>
      ${
        overflowingEls.length > 0
          ? `<ul class="audit-list">${overflowingEls
              .slice(0, 5)
              .map((it) => `<li>${escapeHtml(it)}</li>`)
              .join('')}</ul>`
          : ''
      }
    </div>

    <div class="audit-card">
      <div class="audit-card-head">
        <span>👆 Touch Target (&lt; 42px)</span>
        <span class="badge ${touchStatus}">${smallTargets.length === 0 ? 'IDEAL' : `${smallTargets.length} KECIL`}</span>
      </div>
      <p class="audit-desc">Standar Material Design Android menyarankan minimal 44–48dp agar nyaman ditekan jari.</p>
      ${
        smallTargets.length > 0
          ? `<ul class="audit-list">${smallTargets
              .slice(0, 6)
              .map((it) => `<li>${escapeHtml(it)}</li>`)
              .join('')}${smallTargets.length > 6 ? `<li>...dan ${smallTargets.length - 6} elemen lainnya</li>` : ''}</ul>`
          : ''
      }
    </div>

    <div class="audit-card">
      <div class="audit-card-head">
        <span>🔤 Teks Terlalu Kecil (&lt; 12px)</span>
        <span class="badge ${fontStatus}">${tinyTextCount} ELEMEN</span>
      </div>
      <p class="audit-desc">Teks di bawah 12px sulit dibaca di layar HP Android 360dp, terutama di pencahayaan toko.</p>
    </div>

    <div class="audit-card">
      <div class="audit-card-head">
        <span>📡 Ketergantungan CDN</span>
        <span class="badge ${cdnStatus}">${externalScripts.length} CDN</span>
      </div>
      <p class="audit-desc">${
        externalScripts.length === 0
          ? 'Semua aset dimuat lokal (100% offline-ready).'
          : 'Masih memuat skrip eksternal (berisiko saat Android offline):'
      }</p>
      ${
        externalScripts.length > 0
          ? `<ul class="audit-list">${externalScripts
              .map((src) => `<li>${escapeHtml(src)}</li>`)
              .join('')}</ul>`
          : ''
      }
    </div>
  `;
}

function bindEvents() {
  el.deviceSelect.addEventListener('change', (e) => {
    state.presetKey = e.target.value;
    renderDeviceFrame();
    setTimeout(runAndroidUiUxAudit, 120);
  });

  el.zoomSelect.addEventListener('change', (e) => {
    state.zoomMode = e.target.value;
    renderDeviceFrame();
  });

  el.btnRotate.addEventListener('click', () => {
    state.orientation = state.orientation === 'portrait' ? 'landscape' : 'portrait';
    el.btnRotate.classList.toggle('active', state.orientation === 'landscape');
    renderDeviceFrame();
    setTimeout(runAndroidUiUxAudit, 120);
  });

  el.btnNavMode.addEventListener('click', () => {
    state.navMode = state.navMode === 'gesture' ? 'buttons' : 'gesture';
    renderDeviceFrame();
    setTimeout(runAndroidUiUxAudit, 120);
  });

  el.btnSafeArea.addEventListener('click', () => {
    state.showSafeArea = !state.showSafeArea;
    renderDeviceFrame();
  });

  el.btnReload.addEventListener('click', () => {
    el.frame.contentWindow?.location.reload();
  });

  el.btnRunAudit.addEventListener('click', runAndroidUiUxAudit);

  el.btnHighlightIssues.addEventListener('click', () => {
    state.highlightIssues = !state.highlightIssues;
    el.btnHighlightIssues.classList.toggle('active', state.highlightIssues);
    runAndroidUiUxAudit();
  });

  el.btnToggleDrawer.addEventListener('click', () => {
    state.drawerOpen = !state.drawerOpen;
    el.btnToggleDrawer.classList.toggle('active', state.drawerOpen);
    renderDeviceFrame();
  });

  el.btnAndroidBack?.addEventListener('click', () => {
    const doc = el.frame.contentDocument;
    if (!doc) return;
    // 1. Tutup modal yang sedang terbuka
    const openModal = Array.from(doc.querySelectorAll('.fixed.inset-0:not(.hidden)')).find(
      (m) => m.id !== 'loginOverlay' && m.id !== 'fabBackdrop',
    );
    if (openModal) {
      openModal.classList.add('hidden');
      runAndroidUiUxAudit();
      return;
    }
    // 2. Tutup Speed Dial FAB ala X jika sedang terbuka
    const fabBackdrop = doc.getElementById('fabBackdrop');
    if (fabBackdrop && fabBackdrop.classList.contains('open')) {
      fabBackdrop.click();
      runAndroidUiUxAudit();
      return;
    }
    // 3. Kembali dari Quick View (Transaksi / Customer / Produk / Stok)
    const backBtn = doc.getElementById('btnAppBarBack');
    if (backBtn && !backBtn.classList.contains('hidden')) {
      backBtn.click();
      setTimeout(runAndroidUiUxAudit, 120);
    }
  });

  el.frame.addEventListener('load', () => {
    setTimeout(runAndroidUiUxAudit, 350);
  });

  window.addEventListener('resize', renderDeviceFrame);
}

function init() {
  updateClock();
  setInterval(updateClock, 15000);
  bindEvents();
  renderDeviceFrame();
}

init();
