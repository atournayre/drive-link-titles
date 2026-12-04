/* global DLT */
(async function () {
  'use strict';

  // Réglages (page d'options) : pages hôtes en opt-out, domaines cibles en opt-in.
  async function loadSettings() {
    try {
      return DLT.settingsFrom(await chrome.storage.sync.get(['pageRules', 'targetRules', 'excludedHosts']));
    } catch (e) {
      return DLT.settingsFrom({}); // storage indisponible : valeurs par défaut
    }
  }
  let settings = await loadSettings();
  if (!DLT.isPageEnabled(location.hostname, settings.pageRules)) return;

  // Liens désactivés un par un (menu contextuel), clé = describeLink().key.
  const IGNORED_KEY = 'ignoredLinks';
  let ignored = {};
  try {
    ignored = (await chrome.storage.local.get(IGNORED_KEY))[IGNORED_KEY] || {};
  } catch (e) {
    // storage indisponible : aucun lien ignoré
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const SELECTOR = 'a[href^="http" i]';
  // contenteditable="false" est très courant dans les apps de chat : il ne doit PAS exclure.
  const EDITABLE = '[contenteditable]:not([contenteditable="false"]), textarea';
  const MEDIA = 'img, svg, picture, video, canvas, object';

  /** Lien déjà mis en forme par le site (icône, carte, hovercard…) : on le laisse tel quel. */
  function siteFormatted(link) {
    return DLT.isSiteFormatted({
      className: typeof link.className === 'string' ? link.className : '',
      attributeNames: link.getAttributeNames(),
      hasMedia: link.querySelector(MEDIA) !== null,
    });
  }

  // État gardé dans le monde isolé du content script : la page ne voit ni attribut ni classe
  // qui lui dirait « ce lien a pu être résolu » (= tu as accès à ce document).
  const mounted = new WeakMap(); // lien -> { desc, host, shadow }
  const titles = new Map(); // href -> titre déjà résolu (réaffichage instantané si l'app re-rend le lien)

  // CSSOM (pas de <style>) : pas bloqué par la CSP des pages.
  const rawSheet = new CSSStyleSheet();
  rawSheet.replaceSync(':host { display: inline; }');
  const richSheet = new CSSStyleSheet();
  richSheet.replaceSync(`
    :host { display: inline-flex; align-items: center; gap: 0.35em; vertical-align: bottom; max-width: 100%; }
    .dlt-icon { flex: none; width: 1.1em; height: 1.1em; }
    .dlt-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .dlt-meta { flex: none; font-size: 0.85em; opacity: 0.65; }
  `);

  function svgEl(name, attrs) {
    const el = document.createElementNS(SVG_NS, name);
    for (const [key, value] of Object.entries(attrs || {})) el.setAttribute(key, value);
    return el;
  }

  const PAGE = 'M4.5 1h5.8L14 4.7V14a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1z';
  const WHITE = { fill: '#fff' };
  const OUTLINE = { fill: 'none', stroke: '#fff', 'stroke-width': 1 };
  const ICONS = {
    docs: {
      color: '#4285f4',
      draw: (g) => [[3, 5], [8, 5], [10, 3]].forEach(([y, w]) => g.append(svgEl('rect', { x: 6, y, width: w, height: 1.2, ...WHITE }))),
    },
    sheets: {
      color: '#0f9d58',
      draw: (g) => {
        g.append(svgEl('rect', { x: 5.5, y: 6.5, width: 5, height: 5, ...OUTLINE }));
        g.append(svgEl('path', { d: 'M8 6.5v5M5.5 9h5', stroke: '#fff', 'stroke-width': 1 }));
      },
    },
    slides: { color: '#f4b400', draw: (g) => g.append(svgEl('rect', { x: 5.5, y: 6.5, width: 5, height: 4, ...OUTLINE })) },
    forms: {
      color: '#7248b9',
      draw: (g) => [6, 9].forEach((y) => {
        g.append(svgEl('rect', { x: 5.5, y, width: 1.2, height: 1.2, ...WHITE }));
        g.append(svgEl('rect', { x: 7.7, y, width: 3, height: 1.2, ...WHITE }));
      }),
    },
    file: { color: '#5f6368', draw: (g) => g.append(svgEl('rect', { x: 6, y: 8, width: 5, height: 1.2, ...WHITE })) },
  };

  function buildIcon(kind) {
    const svg = svgEl('svg', { viewBox: '0 0 16 16', class: 'dlt-icon', 'aria-hidden': 'true' });
    if (kind === 'web') {
      const line = { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.1, opacity: 0.7 };
      svg.append(svgEl('circle', { cx: 8, cy: 8, r: 6.2, ...line }));
      svg.append(svgEl('ellipse', { cx: 8, cy: 8, rx: 2.6, ry: 6.2, ...line }));
      svg.append(svgEl('path', { d: 'M1.8 8h12.4', ...line }));
      return svg;
    }
    if (kind === 'folder') {
      svg.append(svgEl('path', {
        d: 'M1.5 3.5a1 1 0 0 1 1-1h3.6l1.4 1.5h6a1 1 0 0 1 1 1v7.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z',
        fill: '#5f6368',
      }));
      return svg;
    }
    const icon = ICONS[kind] || ICONS.file;
    svg.append(svgEl('path', { d: PAGE, fill: icon.color }));
    icon.draw(svg);
    return svg;
  }

  function span(className, text) {
    const el = document.createElement('span');
    el.className = className;
    el.textContent = text;
    return el;
  }

  /**
   * Le titre d'un doc privé ne doit pas être lisible par le JS de la page :
   * tout le contenu du lien vit dans un shadow root *fermé* (pas de a.shadowRoot,
   * ni textContent / innerText). Le lien est mis dans cet état dès le départ, avec son
   * URL d'origine, qu'on ait ou non accès au document : la page ne voit pas la différence.
   */
  function mount(link, state) {
    const host = document.createElement('span');
    const shadow = host.attachShadow({ mode: 'closed' });
    shadow.adoptedStyleSheets = [rawSheet];
    state.text = link.textContent;
    state.prevTitle = link.getAttribute('title');
    shadow.append(state.text);
    link.title = link.href; // l'URL complète reste visible au survol
    link.replaceChildren(host);
    state.host = host;
    state.shadow = shadow;
  }

  function showTitle(state, title) {
    const suffix = DLT.describeSuffix(state.desc);
    state.shadow.adoptedStyleSheets = [richSheet];
    state.shadow.replaceChildren(
      buildIcon(state.desc.kind),
      span('dlt-title', title),
      ...(suffix ? [span('dlt-meta', suffix)] : [])
    );
  }

  /**
   * Remet l'URL brute dans le lien.
   * keep = true (« Afficher l'URL ») : le lien reste à l'écart jusqu'au rechargement de la page.
   * keep = false (lien ou domaine désactivé) : le lien est oublié ; process() le réévaluera.
   */
  function unmount(link, state, keep) {
    if (keep) state.off = true;
    else {
      mounted.delete(link);
      live.delete(link);
    }
    if (state.prevTitle === null) link.removeAttribute('title');
    else link.title = state.prevTitle;
    link.replaceChildren(state.text);
  }

  function revertWhere(predicate, keep) {
    for (const link of [...live]) {
      const state = mounted.get(link);
      if (!state || !link.isConnected) {
        live.delete(link);
        continue;
      }
      if (!state.off && predicate(state)) unmount(link, state, keep);
    }
  }

  const live = new Set(); // liens réécrits (pour pouvoir les remettre en état)
  const seenTargets = new Set(); // domaines cibles vus sur cette page
  const linkCounts = new Map(); // domaine -> nombre de liens bruts vus (pour le popup)
  const counted = new WeakSet();
  const reported = new Set(); // déjà signalés au service worker

  function process(link) {
    if (link.closest(EDITABLE)) return;
    const state = mounted.get(link);

    if (state) {
      if (state.off) return; // « Afficher l'URL »
      // Déjà géré. Si l'app (React, etc.) a remplacé le contenu du lien, on le remet.
      if (state.host.parentNode === link) return;
      if (!DLT.isBareUrlText(link.textContent, link.href) || siteFormatted(link)) return;
      mount(link, state);
      if (titles.has(link.href)) showTitle(state, titles.get(link.href));
      return;
    }

    // Seulement les liens auto (texte = URL) ; un [texte](url) écrit à la main reste intact.
    if (!DLT.isBareUrlText(link.textContent, link.href) || siteFormatted(link)) return;
    const desc = DLT.describeLink(link.href);
    if (!desc) return;
    seenTargets.add(desc.host);
    if (!counted.has(link)) {
      counted.add(link);
      linkCounts.set(desc.host, (linkCounts.get(desc.host) || 0) + 1);
    }
    // Domaine cible non activé : le lien n'est pas touché, rien n'est fetché.
    if (!DLT.targetRule(desc.host, settings.targetRules) || ignored[desc.key]) return;

    const fresh = { desc, host: null, shadow: null, text: '', prevTitle: null, off: false };
    mounted.set(link, fresh);
    live.add(link);
    mount(link, fresh);

    const known = titles.get(link.href);
    if (known) {
      showTitle(fresh, known);
      return;
    }
    chrome.runtime.sendMessage({ type: 'dlt:title', href: link.href }, (response) => {
      if (chrome.runtime.lastError || !response || !response.title) return;
      titles.set(link.href, response.title);
      showTitle(fresh, response.title);
    });
  }

  /** Signale les nouveaux domaines vus, pour la liste de la page d'options. */
  function reportSeen() {
    const fresh = [...seenTargets].filter((h) => !reported.has(h));
    if (!fresh.length) return;
    fresh.forEach((h) => reported.add(h));
    chrome.runtime.sendMessage({ type: 'dlt:seen', targets: fresh }, () => void chrome.runtime.lastError);
  }

  function scanWithin(node) {
    // un nœud texte ajouté dans un lien = l'app a re-rendu le lien
    const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (!element) return;
    const link = element.closest(SELECTOR);
    if (link) process(link);
    if (node.nodeType === Node.ELEMENT_NODE) node.querySelectorAll(SELECTOR).forEach(process);
  }

  // Seuls les nœuds ajoutés sont analysés : léger même sur des pages très dynamiques.
  const added = new Set();
  let timer = null;
  function flush() {
    timer = null;
    const nodes = [...added];
    added.clear();
    nodes.forEach((node) => node.isConnected && scanWithin(node));
    reportSeen();
  }

  scanWithin(document.documentElement);
  reportSeen();

  // Un domaine activé dans les options s'applique tout de suite aux onglets ouverts.
  // Et un domaine désactivé (options ou menu contextuel) remet les liens en URL brute.
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area === 'local' && changes[IGNORED_KEY]) {
      ignored = changes[IGNORED_KEY].newValue || {};
      revertWhere((state) => ignored[state.desc.key], false);
      scanWithin(document.documentElement);
      return;
    }
    if (area !== 'sync' || !changes.targetRules) return;
    settings = await loadSettings();
    revertWhere((state) => !DLT.targetRule(state.desc.host, settings.targetRules), false);
    scanWithin(document.documentElement);
  });

  /** Lien mis en URL brute par « Afficher l'URL » : on remet le titre. */
  function remount(link, state) {
    state.off = false;
    mount(link, state);
    if (titles.has(link.href)) showTitle(state, titles.get(link.href));
  }

  /** « Afficher l'URL / le titre » : bascule chaque lien concerné. */
  function toggle(key) {
    for (const link of [...live]) {
      const state = mounted.get(link);
      if (!state || !link.isConnected || state.desc.key !== key) continue;
      if (state.off) {
        if (!ignored[key]) remount(link, state); // un lien désactivé reste en URL brute
      }
      else unmount(link, state, true);
    }
  }

  // Menu contextuel : « Afficher l'URL / le titre », « Désactiver pour ce lien ».
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (sender.id !== chrome.runtime.id || !message) return false;
    if (message.type === 'dlt:toggle') toggle(message.key);
    if (message.type === 'dlt:collect') {
      // Chaque frame répond séparément au popup (sendResponse ne remonterait qu'une seule frame).
      chrome.runtime.sendMessage(
        { type: 'dlt:frameInfo', nonce: message.nonce, links: Object.fromEntries(linkCounts) },
        () => void chrome.runtime.lastError
      );
    }
    if (message.type === 'dlt:revert') revertWhere((state) => state.desc.key === message.key, true);
    return false;
  });
  new MutationObserver((mutations) => {
    for (const mutation of mutations) mutation.addedNodes.forEach((node) => added.add(node));
    if (added.size && timer === null) timer = setTimeout(flush, 250);
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
