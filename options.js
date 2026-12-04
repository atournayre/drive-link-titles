/* global DLT, DLTUI */
(function () {
  'use strict';

  const DISCOVERED_KEY = 'discovered';
  const IGNORED_KEY = 'ignoredLinks';
  const lists = {
    targets: document.getElementById('targets'),
    pages: document.getElementById('pages'),
    ignored: document.getElementById('ignored'),
  };
  const filters = { targets: '', pages: '', ignored: '' };
  const { t, translatePage, say, el, bare, avatar, toggle, saveRules, requestOrigin, dropOrigin } = DLTUI;

  // --- Onglets -------------------------------------------------------------

  const tabs = [...document.querySelectorAll('[role="tab"]')];
  function selectTab(id) {
    for (const tab of tabs) {
      const selected = tab.id === id;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
    }
    history.replaceState(null, '', '#' + id.replace('tab-', ''));
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => selectTab(tab.id));
    tab.addEventListener('keydown', (event) => {
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
      if (step) event.preventDefault();
      if (!step) return;
      const next = tabs[(i + step + tabs.length) % tabs.length];
      selectTab(next.id);
      next.focus();
    });
  });
  selectTab(['#pages', '#ignored'].includes(location.hash) ? 'tab-' + location.hash.slice(1) : 'tab-targets');

  // --- Données --------------------------------------------------------------

  async function load() {
    const [stored, local] = await Promise.all([
      chrome.storage.sync.get(['pageRules', 'targetRules', 'excludedHosts']),
      chrome.storage.local.get([DISCOVERED_KEY, IGNORED_KEY]),
    ]);
    const discovered = local[DISCOVERED_KEY] || {};
    return {
      ...DLT.settingsFrom(stored),
      discovered: { pages: discovered.pages || {}, targets: discovered.targets || {} },
      ignored: local[IGNORED_KEY] || {},
    };
  }

  async function forget(kind, host) {
    const discovered = (await chrome.storage.local.get(DISCOVERED_KEY))[DISCOVERED_KEY];
    if (!discovered || !discovered[kind] || !discovered[kind][host]) return;
    const next = { ...discovered, [kind]: { ...discovered[kind] } };
    delete next[kind][host];
    await chrome.storage.local.set({ [DISCOVERED_KEY]: next });
  }

  function seenCount(host, seen) {
    if (!host.startsWith('*.')) return seen[host] ? seen[host].count : 0;
    const base = bare(host);
    return Object.keys(seen)
      .filter((h) => h === base || h.endsWith('.' + base))
      .reduce((sum, h) => sum + seen[h].count, 0);
  }

  /** Lignes = règles + hôtes découverts ; les plus vus d'abord, puis par nom. */
  function rowsFor(rules, seen) {
    const hosts = [...new Set([...rules.map((r) => r.host), ...Object.keys(seen)])];
    return hosts
      .map((host) => ({ host, count: seenCount(host, seen) }))
      .sort((a, b) => b.count - a.count || bare(a.host).localeCompare(bare(b.host)));
  }

  // --- Rendu ---------------------------------------------------------------

  function removeButton(host, onClick) {
    const button = el('button', { type: 'button', className: 'icon-btn', textContent: '×', title: t('remove') });
    button.setAttribute('aria-label', t('removeLabel', host));
    button.addEventListener('click', onClick);
    return button;
  }

  function meta(count, exact, effective) {
    const parts = count ? [t('seenCount', count)] : [];
    if (!exact && effective) parts.push(t('via', effective.host));
    return parts.length ? el('div', { className: 'meta', textContent: parts.join(' · ') }) : null;
  }

  function isDefault(host, defaults) {
    return defaults.some((r) => r.host === host);
  }

  function hostLine(host, defaults) {
    const line = el('div', { className: 'host', textContent: host });
    if (isDefault(host, defaults)) line.append(el('span', { className: 'badge', textContent: t('badgeDefault') }));
    return line;
  }

  function targetRow(state, host, count, missing) {
    const exact = state.targetRules.find((r) => r.host === host);
    const effective = DLT.findRule(bare(host), state.targetRules);
    const rule = exact || { host, enabled: !!(effective && effective.enabled), cookies: !!(effective && effective.cookies) };
    const publicHost = DLT.isPublicHostname(bare(host));

    const on = toggle(rule.enabled, t('enableLabel', host), async (input) => {
      if (input.checked) {
        // permissions.request doit partir directement du clic.
        if (!(await requestOrigin(host))) {
          input.checked = false;
          say(t('permissionDenied'));
          return;
        }
      } else {
        dropOrigin(host);
      }
      await saveRules('targetRules', DLT.upsertRule(state.targetRules, { ...rule, enabled: input.checked }));
      say(t('saved'));
    }, t('labelOn'));
    on.input.disabled = !publicHost;

    const cookies = toggle(rule.cookies, t('cookiesLabel', host), async (input) => {
      await saveRules('targetRules', DLT.upsertRule(state.targetRules, { ...rule, cookies: input.checked }));
      say(t('saved'));
    }, t('labelCookies'));
    if (!rule.enabled) cookies.wrap.classList.add('dim');

    const remove = removeButton(host, async () => {
      if (exact && exact.enabled) dropOrigin(host);
      await saveRules('targetRules', state.targetRules.filter((r) => r.host !== host));
      await forget('targets', host);
    });

    return el('li', { className: 'row' + (rule.enabled ? '' : ' off') }, [
      avatar(host),
      el('div', { className: 'main' }, [
        hostLine(host, DLT.DEFAULT_TARGET_RULES),
        meta(count, exact, effective),
        rule.enabled && missing.has(host) && el('div', { className: 'warn', textContent: t('permissionMissing') }),
        !publicHost && el('div', { className: 'warn', textContent: t('localNetwork') }),
      ]),
      cookies.wrap,
      on.wrap,
      remove,
    ]);
  }

  function pageRow(state, host, count) {
    const exact = state.pageRules.find((r) => r.host === host);
    const effective = DLT.findRule(bare(host), state.pageRules);
    const enabled = exact ? exact.enabled : DLT.isPageEnabled(bare(host), state.pageRules);

    const on = toggle(enabled, t('enableLabel', host), async (input) => {
      await saveRules('pageRules', DLT.upsertRule(state.pageRules, { host, enabled: input.checked }));
      say(t('saved'));
    }, t('labelOn'));

    const remove = removeButton(host, async () => {
      await saveRules('pageRules', state.pageRules.filter((r) => r.host !== host));
      await forget('pages', host);
    });

    return el('li', { className: 'row' + (enabled ? '' : ' off') }, [
      avatar(host),
      el('div', { className: 'main' }, [hostLine(host, DLT.DEFAULT_PAGE_RULES), meta(count, exact, effective)]),
      on.wrap,
      remove,
    ]);
  }

  function ignoredRow(key, entry) {
    const remove = removeButton(entry.url, async () => {
      const current = (await chrome.storage.local.get(IGNORED_KEY))[IGNORED_KEY] || {};
      const next = { ...current };
      delete next[key];
      await chrome.storage.local.set({ [IGNORED_KEY]: next });
    });
    remove.setAttribute('aria-label', t('restoreLabel', entry.url));
    let host = '';
    try {
      host = new URL(entry.url).hostname;
    } catch (e) {
      // URL invalide : avatar générique
    }
    return el('li', { className: 'row' }, [
      avatar(host || '?'),
      el('div', { className: 'main' }, [
        el('div', { className: 'host', textContent: entry.url }),
        el('div', { className: 'meta', textContent: new Date(entry.ts).toLocaleString(chrome.i18n.getUILanguage()) }),
      ]),
      remove,
    ]);
  }

  function fill(kind, rows, makeRow, emptyKey) {
    const query = filters[kind];
    const shown = query ? rows.filter((r) => r.host.includes(query)) : rows;
    document.getElementById('count-' + kind).textContent = rows.length ? String(rows.length) : '';
    lists[kind].replaceChildren(
      ...(shown.length
        ? shown.map(makeRow)
        : [el('li', { className: 'empty', textContent: t(rows.length ? 'noMatch' : emptyKey) })])
    );
  }

  let renderId = 0;
  async function render() {
    const id = ++renderId;
    const state = await load();
    const targetRows = rowsFor(state.targetRules, state.discovered.targets);
    // Sites activés dont l'autorisation Chrome manque (ex. réglages synchronisés depuis un autre poste).
    const checks = await Promise.all(
      targetRows.map((r) => chrome.permissions.contains({ origins: [DLT.originFor(r.host)] }).catch(() => false))
    );
    if (id !== renderId) return; // un rendu plus récent est en cours
    const missing = new Set(targetRows.filter((r, i) => !checks[i]).map((r) => r.host));
    fill('targets', targetRows, (r) => targetRow(state, r.host, r.count, missing), 'emptyTargets');
    fill('pages', rowsFor(state.pageRules, state.discovered.pages), (r) => pageRow(state, r.host, r.count), 'emptyPages');
    const ignoredRows = Object.entries(state.ignored)
      .map(([key, entry]) => ({ key, entry, host: String(entry.url).toLowerCase() }))
      .sort((a, b) => b.entry.ts - a.entry.ts);
    fill('ignored', ignoredRows, (r) => ignoredRow(r.key, r.entry), 'emptyIgnored');
  }

  // --- Actions -------------------------------------------------------------

  document.querySelectorAll('.filter').forEach((input) => {
    input.addEventListener('input', () => {
      filters[input.dataset.list] = input.value.trim().toLowerCase();
      render();
    });
  });

  document.getElementById('add-target').addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = event.target.elements.host;
    const host = DLT.normalizeHostPattern(input.value);
    if (!host) return say(t('invalidHost'));
    if (!DLT.isPublicHostname(bare(host))) return say(t('localRefused'));
    const granted = await requestOrigin(host); // directement depuis l'envoi du formulaire
    const { targetRules } = await load();
    const current = targetRules.find((r) => r.host === host);
    await saveRules('targetRules', DLT.upsertRule(targetRules, { host, enabled: granted, cookies: current ? current.cookies : false }));
    input.value = '';
    say(t(granted ? 'addedEnabled' : 'addedDenied'));
  });

  document.getElementById('add-page').addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = event.target.elements.host;
    const host = DLT.normalizeHostPattern(input.value);
    if (!host) return say(t('invalidHost'));
    const { pageRules } = await load();
    await saveRules('pageRules', DLT.upsertRule(pageRules, { host, enabled: false }));
    input.value = '';
    say(t('addedDisabled'));
  });

  document.getElementById('clear-discovered').addEventListener('click', async () => {
    await chrome.storage.local.remove(DISCOVERED_KEY);
    say(t('forgotten'));
  });

  document.getElementById('reset').addEventListener('click', async () => {
    if (!confirm(t('confirmReset'))) return;
    const { targetRules } = await load();
    targetRules
      .filter((r) => r.enabled && !DLT.DEFAULT_TARGET_RULES.some((d) => d.host === r.host))
      .forEach((r) => dropOrigin(r.host));
    await chrome.storage.sync.remove(['pageRules', 'targetRules', 'excludedHosts']);
    say(t('defaultsRestored'));
  });

  // Toute modification (ici, dans un autre onglet, ou par le service worker) redessine la page.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' || (area === 'local' && (changes[DISCOVERED_KEY] || changes[IGNORED_KEY]))) render();
  });

  translatePage('optionsTitle');
  render();
})();
