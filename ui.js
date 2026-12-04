/* global DLT */
/**
 * Helpers partagés par la page d'options et le popup (DOM, traduction, réglages).
 */
(function (root) {
  'use strict';

  /** Texte traduit (_locales/<langue>/messages.json). */
  function t(key, ...subs) {
    return chrome.i18n.getMessage(key, subs.map(String)) || key;
  }

  function translatePage(titleKey) {
    document.documentElement.lang = chrome.i18n.getUILanguage();
    if (titleKey) document.title = t(titleKey);
    document.querySelectorAll('[data-i18n]').forEach((node) => {
      node.textContent = t(node.dataset.i18n);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => {
      node.placeholder = t(node.dataset.i18nPlaceholder);
    });
    document.querySelectorAll('[data-i18n-label]').forEach((node) => {
      node.setAttribute('aria-label', t(node.dataset.i18nLabel));
      node.title = t(node.dataset.i18nLabel);
    });
  }

  let toastTimer = null;
  function say(message) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2500);
  }

  function el(tag, props, children) {
    const node = Object.assign(document.createElement(tag), props || {});
    if (children) node.append(...children.filter(Boolean));
    return node;
  }

  const bare = (host) => host.replace(/^\*\./, '');

  function avatar(host) {
    const name = bare(host);
    let hash = 0;
    for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    const node = el('span', { className: 'avatar', textContent: name.replace(/^www\./, '')[0] || '?' });
    node.style.background = `hsl(${hash % 360} 45% 45%)`;
    node.setAttribute('aria-hidden', 'true');
    return node;
  }

  function toggle(checked, label, onChange, text) {
    const input = el('input', { type: 'checkbox', checked });
    input.setAttribute('aria-label', label);
    input.addEventListener('change', () => onChange(input));
    const wrap = el('label', { className: 'switch' }, [
      text && el('span', { className: 'lbl', textContent: text }),
      input,
      el('span', { className: 'track' }),
    ]);
    return { wrap, input };
  }

  async function loadSettings() {
    return DLT.settingsFrom(await chrome.storage.sync.get(['pageRules', 'targetRules', 'excludedHosts']));
  }

  async function saveRules(key, rules) {
    try {
      await chrome.storage.sync.set({ [key]: rules });
      if (key === 'pageRules') await chrome.storage.sync.remove('excludedHosts'); // ancien format
    } catch (e) {
      say(t('error', e.message));
      throw e;
    }
  }

  async function requestOrigin(host) {
    try {
      return await chrome.permissions.request({ origins: [DLT.originFor(host)] });
    } catch (e) {
      say(t('error', e.message));
      return false;
    }
  }

  function dropOrigin(host) {
    // Échoue (sans conséquence) pour les permissions obligatoires du manifest (Google).
    chrome.permissions.remove({ origins: [DLT.originFor(host)] }).catch(() => {});
  }

  root.DLTUI = { t, translatePage, say, el, bare, avatar, toggle, loadSettings, saveRules, requestOrigin, dropOrigin };
})(globalThis);
