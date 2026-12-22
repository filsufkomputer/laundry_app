import { KILOAN_STAGES } from '../../config/constants.js';
import { apiClient } from '../../data/apiClient.js';
import { appState } from '../../core/state.js';
import { byId, escapeHtml } from '../../core/dom.js';
import { showToast } from '../../core/dialogs.js';
import { ICONS } from '../../core/icons.js';

function buildStepIndicator(tahap) {
  const stepIndex =
    tahap === KILOAN_STAGES.PROSES ? 1 : tahap === KILOAN_STAGES.SELESAI ? 2 : 3;
  const steps = ['Cuci', 'Selesai', 'Siap Ambil'];

  return `<div class="grid grid-cols-3 gap-1.5 pt-1">
    ${steps
      .map((label, idx) => {
        const active = idx + 1 <= stepIndex;
        const barColor =
          stepIndex === 1
            ? 'bg-[#D98A1A]'
            : stepIndex === 2
              ? 'bg-[#0E9F9A]'
              : 'bg-[#0D2B2F]';
        return `<div class="space-y-1">
          <div class="h-1.5 rounded-full ${active ? barColor : 'bg-[#E6E1D6]'}"></div>
          <div class="text-xs font-semibold ${active ? 'text-[#0D2B2F]' : 'text-[#9BA8AA]'}">${label}</div>
        </div>`;
      })
      .join('')}
  </div>`;
}

export function renderKiloanQueue() {
  const container = byId('listLaundryKiloan');
  const badgeCount = byId('lblCountKiloan');
  const homeStat = byId('homeKiloanCount');
  if (!container) return;

  const list = apiClient.queue.list();
  if (badgeCount) badgeCount.innerText = `${list.length} Aktif`;
  if (homeStat) homeStat.innerText = String(list.length);

  if (list.length === 0) {
    container.innerHTML =
      '<div class="atelier-card-muted p-6 text-center text-sm text-[#7B8E91]">Belum ada antrean laundry kiloan aktif.</div>';
    return;
  }

  container.innerHTML = list
    .map((item) => {
      let btnClass = 'bg-[#0D2B2F] hover:bg-[#13464B] text-white';
      let btnLabel = 'Tandai Diambil';
      let pillCls = 'bg-[#E3F5F4] text-[#0B7D79]';

      if (item.tahap === KILOAN_STAGES.PROSES) {
        btnClass = 'bg-[#FEF4E2] hover:bg-[#FDE6C0] text-[#9A5E0C] border border-[#F3D19B]';
        btnLabel = 'Selesai Cuci';
        pillCls = 'bg-[#FEF4E2] text-[#9A5E0C]';
      } else if (item.tahap === KILOAN_STAGES.SELESAI) {
        btnClass = 'bg-[#0E9F9A] hover:bg-[#0B7D79] text-white';
        btnLabel = 'Siap Deliver';
        pillCls = 'bg-[#E3F5F4] text-[#0B7D79]';
      }

      return `<article class="atelier-card p-4 space-y-3">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="font-mono text-xs font-bold px-2.5 py-0.5 rounded-lg bg-[#F0EDE5] text-[#0D2B2F]">${escapeHtml(item.no_nota)}</span>
              <span class="text-xs font-bold px-2.5 py-0.5 rounded-full ${pillCls}">${escapeHtml(item.tahap)}</span>
            </div>
            <h4 class="font-bold text-sm text-[#0D2B2F] mt-1.5 truncate">${escapeHtml(item.nama_pelanggan)}</h4>
            <p class="text-xs text-[#4E6366] mt-0.5">${escapeHtml(item.service_kg)}</p>
          </div>
        </div>

        ${buildStepIndicator(item.tahap)}

        <div class="pt-1">
          <button type="button" data-action="advance-kiloan" data-id="${escapeHtml(item.id)}"
            class="w-full min-h-[44px] px-4 py-2.5 rounded-xl font-bold text-xs ${btnClass} inline-flex items-center justify-center gap-2 transition">
            <span>${btnLabel}</span>
            ${ICONS.arrowRight('w-3.5 h-3.5')}
          </button>
        </div>
      </article>`;
    })
    .join('');
}

export function addOrderToKiloanQueue(order) {
  if (!order || !Array.isArray(order.items)) return;

  const itemKiloan = [];
  order.items.forEach((it) => {
    const prod = appState.products.find((p) => String(p.id) === String(it.id));
    const tipe = ((prod && prod.tipe) || it.tipe || '').toLowerCase().trim();
    const satuan = ((prod && prod.satuan) || it.satuan || '').toLowerCase().trim();
    const namaLower = String(it.nama || '').toLowerCase();

    if (tipe === 'barang') return;

    const isSatuanKg = satuan === 'kg';
    const isNamaKiloan = !satuan && (/\bkilo(an)?\b/.test(namaLower) || /\bkg\b/.test(namaLower));
    if (isSatuanKg || isNamaKiloan) {
      itemKiloan.push(`${it.nama} (${it.qty} kg)`);
    }
  });

  if (itemKiloan.length === 0) return;

  apiClient.queue.addItem({
    id: `KLN-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    no_nota: order.no_nota,
    nama_pelanggan: order.nama_pelanggan,
    service_kg: itemKiloan.join(', '),
    tahap: KILOAN_STAGES.PROSES,
  });

  renderKiloanQueue();
}

export function initKiloanQueueModule() {
  byId('listLaundryKiloan')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="advance-kiloan"]');
    if (!btn) return;
    const res = apiClient.queue.advanceStage(btn.dataset.id);
    renderKiloanQueue();
    if (res.removed && res.nota) {
      showToast(`Laundry nota ${res.nota} sudah diambil & dihapus dari daftar.`, 'success');
    }
  });
}
