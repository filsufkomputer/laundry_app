import { apiClient } from '../data/apiClient.js';

/**
 * Short nota number generator (AA-1 .. AA-99999 -> AB-1 ...).
 */
export function nextPrefixHuruf(prefix) {
  const chars = String(prefix || 'AA').toUpperCase().split('');
  let i = chars.length - 1;
  while (i >= 0) {
    if (chars[i] < 'Z') {
      chars[i] = String.fromCharCode(chars[i].charCodeAt(0) + 1);
      return chars.join('');
    }
    chars[i] = 'A';
    i--;
  }
  return 'AA';
}

export function isShortNota(nota) {
  return /^[A-Z]{2}-\d+$/.test(String(nota || '').trim().toUpperCase());
}

export function generateShortNota(lastNota) {
  if (!lastNota) return 'AA-1';
  const match = String(lastNota).trim().toUpperCase().match(/^([A-Z]{2})-(\d+)$/);
  if (!match) return 'AA-1';

  const prefix = match[1];
  const num = parseInt(match[2], 10);
  if (Number.isNaN(num)) return 'AA-1';
  if (num >= 99999) {
    return `${nextPrefixHuruf(prefix)}-1`;
  }
  return `${prefix}-${num + 1}`;
}

export function recordShortNota(nota) {
  if (!isShortNota(nota)) return;
  const cleanNota = String(nota).trim().toUpperCase();
  const prev = apiClient.settings.getLastShortNota();
  if (!prev) {
    apiClient.settings.saveLastShortNota(cleanNota);
    return;
  }

  const mPrev = prev.match(/^([A-Z]{2})-(\d+)$/);
  const mCurr = cleanNota.match(/^([A-Z]{2})-(\d+)$/);
  if (mPrev && mCurr) {
    if (mCurr[1] > mPrev[1] || (mCurr[1] === mPrev[1] && parseInt(mCurr[2], 10) >= parseInt(mPrev[2], 10))) {
      apiClient.settings.saveLastShortNota(cleanNota);
    }
  }
}

export function getNextShortNotaCandidate() {
  const lastSaved = apiClient.settings.getLastShortNota();
  return generateShortNota(lastSaved);
}
