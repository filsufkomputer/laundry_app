/**
 * Crisp 2px-stroke inline SVG icons (100% offline-safe, consistent across Android WebView).
 */
const SVG_ATTRS =
  'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

export const ICONS = Object.freeze({
  plus: (cls = 'w-5 h-5') =>
    `<svg class="${cls}" ${SVG_ATTRS}><path d="M12 5v14M5 12h14"/></svg>`,
  minus: (cls = 'w-4 h-4') =>
    `<svg class="${cls}" ${SVG_ATTRS}><path d="M5 12h14"/></svg>`,
  trash: (cls = 'w-4 h-4') =>
    `<svg class="${cls}" ${SVG_ATTRS}><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`,
  edit: (cls = 'w-4 h-4') =>
    `<svg class="${cls}" ${SVG_ATTRS}><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
  tag: (cls = 'w-4 h-4') =>
    `<svg class="${cls}" ${SVG_ATTRS}><path d="M12 2H2v10l9.29 9.29a1 1 0 0 0 1.41 0l7.59-7.59a1 1 0 0 0 0-1.41Z"/><path d="M7 7h.01"/></svg>`,
  box: (cls = 'w-4 h-4') =>
    `<svg class="${cls}" ${SVG_ATTRS}><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>`,
  cart: (cls = 'w-4 h-4') =>
    `<svg class="${cls}" ${SVG_ATTRS}><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>`,
  printer: (cls = 'w-4 h-4') =>
    `<svg class="${cls}" ${SVG_ATTRS}><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect width="12" height="8" x="6" y="14"/></svg>`,
  wallet: (cls = 'w-4 h-4') =>
    `<svg class="${cls}" ${SVG_ATTRS}><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/></svg>`,
  key: (cls = 'w-4 h-4') =>
    `<svg class="${cls}" ${SVG_ATTRS}><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>`,
  phone: (cls = 'w-3.5 h-3.5') =>
    `<svg class="${cls}" ${SVG_ATTRS}><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`,
  pin: (cls = 'w-3.5 h-3.5') =>
    `<svg class="${cls}" ${SVG_ATTRS}><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>`,
  arrowRight: (cls = 'w-4 h-4') =>
    `<svg class="${cls}" ${SVG_ATTRS}><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>`,
  check: (cls = 'w-4 h-4') =>
    `<svg class="${cls}" ${SVG_ATTRS}><polyline points="20 6 9 17 4 12"/></svg>`,
  eye: (cls = 'w-5 h-5') =>
    `<svg class="${cls}" ${SVG_ATTRS}><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`,
  eyeOff: (cls = 'w-5 h-5') =>
    `<svg class="${cls}" ${SVG_ATTRS}><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>`,
  washerDrum: (isRunning = false, isDryer = false) => {
    const ringColor = isRunning ? (isDryer ? '#D98A1A' : '#0E9F9A') : '#CBD5E1';
    const innerFill = isRunning ? (isDryer ? '#FEF3C7' : '#CCFBF1') : '#F1F5F9';
    return `<svg class="w-12 h-12" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect x="6" y="4" width="36" height="40" rx="8" fill="#FFFFFF" stroke="#E2DFD7" stroke-width="2"/>
      <circle cx="14" cy="10" r="1.75" fill="${isRunning ? ringColor : '#94A3B8'}"/>
      <rect x="20" y="8.5" width="14" height="3" rx="1.5" fill="#E2E8F0"/>
      <circle cx="24" cy="27" r="11" fill="${innerFill}" stroke="${ringColor}" stroke-width="2.5"/>
      <circle cx="24" cy="27" r="7" stroke="${ringColor}" stroke-width="1.5" stroke-dasharray="${isRunning ? '6 4' : 'none'}" class="${isRunning ? 'drum-spin' : ''}"/>
      ${
        isRunning
          ? `<path d="M17.5 28c2-2 4.5-2 6.5 0s4.5 2 6.5 0" stroke="${ringColor}" stroke-width="2" stroke-linecap="round"/>`
          : `<circle cx="24" cy="27" r="2.2" fill="#CBD5E1"/>`
      }
    </svg>`;
  },
});
