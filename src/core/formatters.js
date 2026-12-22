/**
 * Formatting and dynamic date helpers.
 * Always computes current local date dynamically so midnight rollover never gets stale.
 */
export function getTodayStr() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}

export function getCurrentYearMonth() {
  return getTodayStr().substring(0, 7);
}

export function getCurrentYear() {
  return getTodayStr().substring(0, 4);
}

export function shiftDateStr(dateStr, deltaDays) {
  const base = dateStr || getTodayStr();
  const [y, m, d] = base.split('-').map((n) => parseInt(n, 10));
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + deltaDays);
  return [
    dt.getFullYear(),
    String(dt.getMonth() + 1).padStart(2, '0'),
    String(dt.getDate()).padStart(2, '0'),
  ].join('-');
}

export function formatRp(angka) {
  return 'Rp ' + new Intl.NumberFormat('id-ID').format(Number(angka) || 0);
}

export function textCenter(text, width) {
  if (!text) return '';
  let str = String(text);
  if (str.length > width) str = str.substring(0, width);
  const spaces = width - str.length;
  if (spaces <= 0) return str;
  const padLeft = Math.floor(spaces / 2);
  const padRight = spaces - padLeft;
  return ' '.repeat(padLeft) + str + ' '.repeat(padRight);
}

export function formatRowLeftRight(leftText, rightText, width) {
  const left = String(leftText || '');
  const right = String(rightText || '');
  const spaceLen = width - left.length - right.length;
  if (spaceLen < 1) {
    return `${left}\n${' '.repeat(Math.max(0, width - right.length))}${right}`;
  }
  return `${left}${' '.repeat(spaceLen)}${right}`;
}
