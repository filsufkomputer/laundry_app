/**
 * Safe DOM helpers and HTML escaping to prevent XSS and broken inline markup.
 */
const HTML_ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);
}

export function byId(id) {
  return document.getElementById(id);
}

export function qs(selector, root = document) {
  return root.querySelector(selector);
}

export function qsa(selector, root = document) {
  return Array.from(root.querySelectorAll(selector));
}

export function restoreFocus(selector) {
  setTimeout(() => {
    window.focus();
    let el = selector ? document.querySelector(selector) : null;
    if (!el) {
      const activeTab = document.querySelector('.tab-content:not(.hidden)');
      if (activeTab) {
        el = activeTab.querySelector(
          'input:not([disabled]):not([readonly]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])',
        );
      }
    }
    if (el) {
      el.focus();
      if (typeof el.select === 'function' && el.type === 'text') {
        el.select();
      }
    }
  }, 60);
}
