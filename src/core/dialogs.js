import { appState } from './state.js';
import { byId, restoreFocus } from './dom.js';

/**
 * Non-blocking top pill toast (Atelier Petrol/Teal/Coral) & tactile confirm/prompt sheets.
 */
export function showToast(pesan, tipe = 'success') {
  const box = byId('toastNotif');
  if (!box) return;

  const palette =
    tipe === 'error'
      ? 'bg-[#C83E31] text-white border border-white/15'
      : tipe === 'warn'
        ? 'bg-[#B87212] text-white border border-white/15'
        : 'bg-[#0D2B2F] text-white border border-[#14B8A6]/40';

  box.className = `fixed top-3 right-3 left-3 sm:left-auto sm:max-w-sm z-[9999] px-4 py-3.5 rounded-2xl text-sm font-semibold shadow-2xl no-print text-center sm:text-left ${palette}`;
  box.innerText = String(pesan || '').replace(/^[✅❌⚠️]\s*/, '');
  box.classList.remove('hidden');

  clearTimeout(appState.timers.toast);
  appState.timers.toast = setTimeout(() => {
    box.classList.add('hidden');
  }, 3000);
}

export function customConfirm(pesan, onYes, onNo) {
  const modal = byId('modalDialogCustom');
  const titleEl = byId('customDialogTitle');
  const msgEl = byId('customDialogMsg');
  const inputWrap = byId('customDialogInputWrap');
  const btnOk = byId('customDialogOk');
  const btnCancel = byId('customDialogCancel');
  if (!modal) return;

  titleEl.innerText = 'Konfirmasi';
  msgEl.innerText = pesan;
  inputWrap.classList.add('hidden');
  modal.classList.remove('hidden');

  btnOk.onclick = () => {
    modal.classList.add('hidden');
    if (typeof onYes === 'function') onYes();
    restoreFocus();
  };

  btnCancel.onclick = () => {
    modal.classList.add('hidden');
    restoreFocus();
    if (typeof onNo === 'function') onNo();
  };

  setTimeout(() => btnOk.focus(), 30);
}

function openInputPrompt({ judul, pesan = '', defaultVal = '', inputType = 'text', onSubmit, onCancel }) {
  const modal = byId('modalDialogCustom');
  const titleEl = byId('customDialogTitle');
  const msgEl = byId('customDialogMsg');
  const inputWrap = byId('customDialogInputWrap');
  const inputEl = byId('customDialogInput');
  const btnOk = byId('customDialogOk');
  const btnCancel = byId('customDialogCancel');
  if (!modal) return;

  titleEl.innerText = judul;
  msgEl.innerText = pesan;
  inputWrap.classList.remove('hidden');
  inputEl.type = inputType;
  inputEl.value = defaultVal !== undefined && defaultVal !== null ? String(defaultVal) : '';
  modal.classList.remove('hidden');

  const submitFn = () => {
    const val = inputEl.value;
    inputEl.value = '';
    inputEl.type = 'text';
    modal.classList.add('hidden');
    if (typeof onSubmit === 'function') onSubmit(val);
  };

  btnOk.onclick = submitFn;
  inputEl.onkeydown = (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      submitFn();
    }
  };

  btnCancel.onclick = () => {
    inputEl.value = '';
    inputEl.type = 'text';
    modal.classList.add('hidden');
    restoreFocus();
    if (typeof onCancel === 'function') onCancel();
  };

  setTimeout(() => {
    inputEl.focus();
    if (inputType === 'text') inputEl.select();
  }, 30);
}

export function customPrompt(judul, defaultVal, onSubmit, onCancel) {
  openInputPrompt({ judul, defaultVal, inputType: 'text', onSubmit, onCancel });
}

export function customPasswordPrompt(judul, pesan, onSubmit, onCancel) {
  openInputPrompt({ judul, pesan, defaultVal: '', inputType: 'password', onSubmit, onCancel });
}
