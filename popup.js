/* global DLT, DLTUI */
(async function () {
  'use strict';

  const { t, translatePage, say, el, avatar, toggle, loadSettings, saveRules, requestOrigin, dropOrigin } = DLTUI;
  const siteBox = document.getElementById('site');
  const linksSection = document.getElementById('links-section');
  const list = document.getElementById('links');

  translatePage();
  for (const id of ['open-options', 'open-options-link']) {
    document.getElementById(id).addEventListener('click', () => {
      chrome.runtime.openOptionsPage();
      window.close();
    });
  }

  // activeTab : l'URL de l'onglet est lisible parce que l'utilisateur a cliqué sur l'icône.
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let pageHost = '';
  try {
    const url = new URL(tab && tab.url);
    if (/^https?:$/.test(url.protocol)) pageHost = url.hostname;
  } catch (e) {
    // pas d'URL lisible (page interne de Chrome, etc.)
  }

  let settings = await loadSettings();
  let pageToggled = false;
  const counts = {}; // domaine cible -> nombre de liens bruts, toutes frames confondues

  // --- Site courant ----------------------------------------------------------

  function renderSite() {
    if (!pageHost) {
      siteBox.replaceChildren(el('div', { className: 'main' }, [el('div', { className: 'note', textContent: t('popupUnavailable') })]));
      linksSection.hidden = true;
      return;
    }
    const rule = DLT.findRule(pageHost, settings.pageRules);
    const enabled = DLT.isPageEnabled(pageHost, settings.pageRules);
    const on = toggle(enabled, t('enableLabel', pageHost), async (input) => {
      await saveRules('pageRules', DLT.upsertRule(settings.pageRules, { host: pageHost, enabled: input.checked }));
      pageToggled = true;
    }, t('labelOn'));

    const notes = [];
    if (rule && rule.host !== pageHost) notes.push(t('via', rule.host));
    if (!enabled) notes.push(t('popupDisabledHere'));
    const main = el('div', { className: 'main' }, [
      el('div', { className: 'host', textContent: pageHost }),
      notes.length && el('div', { className: 'note', textContent: notes.join(' · ') }),
    ]);
    if (pageToggled) {
      const reload = el('button', { type: 'button', className: 'reload', textContent: t('popupReload') });
      reload.addEventListener('click', () => {
        chrome.tabs.reload(tab.id);
        window.close();
      });
      main.append(reload);
    }
    siteBox.replaceChildren(avatar(pageHost), main, on.wrap);
  }

  // --- Domaines des liens de la page -----------------------------------------

  function linkRow(host, count) {
    const rule = DLT.targetRule(host, settings.targetRules);
    const publicHost = DLT.isPublicHostname(host);
    const on = toggle(!!rule, t('enableLabel', host), async (input) => {
      const exact = settings.targetRules.find((r) => r.host === host);
      const cookies = exact ? exact.cookies : false;
      if (input.checked) {
        // La demande d'autorisation peut fermer le popup : la règle est enregistrée avant,
        // puis annulée si l'autorisation est refusée (popup encore ouvert).
        await saveRules('targetRules', DLT.upsertRule(settings.targetRules, { host, enabled: true, cookies }));
        if (!(await requestOrigin(host))) {
          await saveRules('targetRules', DLT.upsertRule(settings.targetRules, { host, enabled: false, cookies }));
          say(t('permissionDenied'));
        }
      } else {
        await saveRules('targetRules', DLT.upsertRule(settings.targetRules, { host, enabled: false, cookies }));
        if (exact && !DLT.GOOGLE_HOSTS.includes(host)) dropOrigin(host);
      }
    }, t('labelOn'));
    on.input.disabled = !publicHost;
    return el('li', { className: 'row' + (rule ? '' : ' off') }, [
      avatar(host),
      el('div', { className: 'main' }, [
        el('div', { className: 'host', textContent: host }),
        el('div', { className: 'meta', textContent: t('popupLinkCount', count) }),
      ]),
      on.wrap,
    ]);
  }

  let answered = false;
  function renderLinks() {
    const hosts = Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b));
    if (!hosts.length) {
      list.replaceChildren(el('li', { className: 'empty', textContent: t(answered ? 'popupNoLinks' : 'popupScanning') }));
      return;
    }
    list.replaceChildren(...hosts.map((h) => linkRow(h, counts[h])));
  }

  // Chaque frame de l'onglet (iframes comprises) répond par son propre message.
  const nonce = Math.random().toString(36).slice(2);
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (sender.id !== chrome.runtime.id || !message || message.type !== 'dlt:frameInfo') return false;
    if (!sender.tab || sender.tab.id !== tab.id || message.nonce !== nonce) return false;
    for (const [host, n] of Object.entries(message.links || {})) {
      if (typeof n === 'number' && DLT.normalizeHostPattern(host) === host) counts[host] = (counts[host] || 0) + n;
    }
    answered = true;
    renderLinks();
    return false;
  });

  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== 'sync') return;
    settings = await loadSettings();
    renderSite();
    renderLinks();
  });

  renderSite();
  renderLinks();
  if (pageHost && tab) {
    chrome.tabs.sendMessage(tab.id, { type: 'dlt:collect', nonce }, () => void chrome.runtime.lastError);
    setTimeout(() => {
      answered = true;
      renderLinks();
    }, 600);
  }
})();
