import { apiClient } from '../data/apiClient.js';
import { DEFAULT_SETTINGS } from '../config/constants.js';
import { byId, restoreFocus } from '../core/dom.js';
import { showToast } from '../core/dialogs.js';
import { formatRowLeftRight, formatRp, textCenter } from '../core/formatters.js';

/**
 * Synchronizes logo display directly from stored DataURL (works 100% offline).
 */
export async function refreshLogoUI() {
  const logoDataUrl = await apiClient.settings.getLogo();
  const navImg = byId('navLogoImg');
  const navFallback = byId('navLogoFallback');
  const prevImg = byId('previewLogoPengaturan');
  const strukImg = byId('strukLogoImg');

  const hasLogo = Boolean(logoDataUrl);

  if (navImg) {
    if (hasLogo) {
      navImg.src = logoDataUrl;
      navImg.classList.remove('hidden');
      if (navFallback) navFallback.classList.add('hidden');
    } else {
      navImg.removeAttribute('src');
      navImg.classList.add('hidden');
      if (navFallback) navFallback.classList.remove('hidden');
    }
  }

  if (prevImg) {
    if (hasLogo) {
      prevImg.src = logoDataUrl;
      prevImg.style.opacity = '1';
    } else {
      prevImg.removeAttribute('src');
      prevImg.style.opacity = '0.25';
    }
  }

  if (strukImg) {
    if (hasLogo) {
      strukImg.src = logoDataUrl;
      strukImg.classList.remove('hidden');
    } else {
      strukImg.removeAttribute('src');
      strukImg.classList.add('hidden');
    }
  }
}

export function buildReceiptText(order, settings = DEFAULT_SETTINGS, fallbackCashier = 'Admin') {
  const nToko = settings.laundryNama || DEFAULT_SETTINGS.laundryNama;
  const aToko = settings.laundryAlamat || '';
  const tToko = settings.laundryTelp || '';
  const strukFooter = settings.strukFooter || 'TERIMA KASIH';
  const printerWidth = String(settings.printerWidth || '58');
  const maxChars = printerWidth === '80' ? 48 : 32;

  const separator = '='.repeat(maxChars);
  const dash = '-'.repeat(maxChars);

  let content =
    `${separator}\n` +
    `${textCenter(nToko.toUpperCase(), maxChars)}\n` +
    `${textCenter(aToko, maxChars)}\n` +
    `${textCenter(`Telp/WA: ${tToko}`, maxChars)}\n` +
    `${separator}\n`;

  content +=
    `Nota   : ${order.no_nota}\n` +
    `Tgl    : ${order.tgl_transaksi}\n` +
    `Kasir  : ${order.kasir || fallbackCashier}\n` +
    `Nama   : ${order.nama_pelanggan}\n` +
    `Selesai: ${order.tgl_selesai || '-'} ${order.jam_selesai || ''}\n` +
    `Status : ${order.status_bayar} (${order.metode_bayar || 'TUNAI'})\n` +
    `${dash}\n`;

  (order.items || []).forEach((it) => {
    const namaItem = it.nama.length > maxChars ? it.nama.substring(0, maxChars) : it.nama;
    const qtyHarga = `  ${it.qty} x ${formatRp(it.harga)}`;
    const subItem = formatRp(it.harga * it.qty);
    content += `${namaItem}\n${formatRowLeftRight(qtyHarga, subItem, maxChars)}\n`;
  });

  const footerFormatted = String(strukFooter || '')
    .split(/\r?\n/)
    .map((line) => textCenter(line.trim(), maxChars))
    .join('\n');

  content +=
    `${dash}\n` +
    `${formatRowLeftRight('Subtotal :', formatRp(order.subtotal), maxChars)}\n` +
    `${formatRowLeftRight('Diskon   :', formatRp(order.diskon || 0), maxChars)}\n` +
    `${formatRowLeftRight('TOTAL    :', formatRp(order.total), maxChars)}\n` +
    `${separator}\n` +
    `${footerFormatted}\n` +
    `${separator}\n`;

  return content;
}

export async function openReceiptPreview(order) {
  await refreshLogoUI();
  const settings = await apiClient.settings.getSettings();
  const session = apiClient.auth.getSession();
  const printerWidth = String(settings.printerWidth || '58');
  const activePrinter = settings.printerName || '';

  const content = buildReceiptText(order, settings, session?.username || 'Admin');
  const strukTextEl = byId('strukText');
  if (strukTextEl) strukTextEl.innerText = content;

  const lblTarget = byId('lblPrinterTarget');
  if (lblTarget) {
    lblTarget.innerText = activePrinter
      ? `Target: ${activePrinter} (${printerWidth}mm)`
      : 'Target: Dialog Cetak Android / Browser';
  }

  byId('modalStruk')?.classList.remove('hidden');
}

export function closeReceiptPreview() {
  byId('modalStruk')?.classList.add('hidden');
  restoreFocus('#posSelectPelanggan');
}

function triggerBrowserPrint(width) {
  document.body.classList.toggle('print-80mm', String(width) === '80');
  window.print();
}

export async function sendToThermalPrinter(printerName, textContent, width, isTest = false) {
  const btnCetak = byId('btnCetakFisik');
  if (btnCetak && !isTest) {
    btnCetak.disabled = true;
    btnCetak.innerText = '⏳ Mencetak...';
  }

  try {
    document.body.classList.toggle('print-80mm', String(width) === '80');
    const data = await apiClient.settings.printReceipt({ printerName, text: textContent, width });
    if (data.status === 'SUCCESS') {
      if (isTest) showToast(data.message || 'Test print dikirim!', 'success');
    } else {
      showToast(`Gagal cetak langsung ke ${printerName}: ${data.message || 'Cek koneksi printer.'}`, 'warn');
      if (!isTest) triggerBrowserPrint(width);
    }
  } catch {
    if (!isTest) triggerBrowserPrint(width);
    else showToast('Tidak dapat menghubungi service print.', 'warn');
  } finally {
    if (btnCetak && !isTest) {
      btnCetak.disabled = false;
      btnCetak.innerText = '🖨️ Cetak';
    }
  }
}

export async function printPhysicalReceipt() {
  const settings = await apiClient.settings.getSettings();
  const printerName = settings.printerName || '';
  const printerWidth = String(settings.printerWidth || '58');
  const strukContent = byId('strukText')?.innerText || '';

  document.body.classList.toggle('print-80mm', printerWidth === '80');

  if (printerName && printerName !== 'Android Print / Bluetooth') {
    await sendToThermalPrinter(printerName, strukContent, printerWidth, false);
  } else {
    window.print();
  }
}

export async function runTestPrintThermal(printerName, width = '58') {
  if (!printerName) {
    showToast('Pilih nama printer terlebih dahulu pada dropdown!', 'warn');
    return;
  }
  const maxChars = String(width) === '80' ? 48 : 32;
  const sep = '='.repeat(maxChars);
  const testText =
    `${sep}\n` +
    `${textCenter('TEST PRINT THERMAL', maxChars)}\n` +
    `${textCenter('PAPA LOLO LAUNDRY', maxChars)}\n` +
    `${sep}\n` +
    `Printer : ${printerName}\n` +
    `Kertas  : ${width}mm (${maxChars} char)\n` +
    `Koneksi : Bluetooth / Direct\n` +
    `${sep}\n` +
    `${textCenter('STATUS: OK BERHASIL', maxChars)}\n` +
    `${sep}\n`;

  await sendToThermalPrinter(printerName, testText, width, true);
}
