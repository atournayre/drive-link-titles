/* global DLT */
importScripts('lib.js');

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // un titre change rarement
const FAILURE_TTL_MS = 5 * 60 * 1000; // évite de re-fetch en boucle une page inaccessible
const MAX_CONCURRENT = 4;
const MAX_BYTES = 256 * 1024; // le <title> est tout au début du HTML
const DISCOVERED_KEY = 'discovered';

const inflight = new Map(); // key -> Promise<string>
const failures = new Map(); // key -> timestamp
const waiting = [];
let running = 0;

let settingsPromise = null;
function getSettings() {
  if (!settingsPromise) {
    settingsPromise = chrome.storage.sync
      .get(['pageRules', 'targetRules', 'excludedHosts'])
      .then(DLT.settingsFrom);
  }
  return settingsPromise;
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync') return;
  settingsPromise = null;
  if (changes.targetRules || changes.pageRules) rebuildMenus().catch(() => {});
});

function limited(task) {
  return new Promise((resolve, reject) => {
    const start = () => {
      running++;
      task().then(resolve, reject).finally(() => {
        running--;
        const next = waiting.shift();
        if (next) next();
      });
    };
    if (running < MAX_CONCURRENT) start();
    else waiting.push(start);
  });
}

/** Lit le flux jusqu'à </title> puis l'annule : inutile de télécharger toute la page. */
async function readHead(response) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let html = '';
  let bytes = 0;
  try {
    while (bytes < MAX_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      html += decoder.decode(value, { stream: true });
      if (/<\/title>/i.test(html)) break;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  return html;
}

async function fetchTitle(desc, rule) {
  const response = await fetch(desc.fetchUrl, {
    credentials: rule.cookies ? 'include' : 'omit',
    redirect: 'follow',
  });
  if (!response.ok) {
    response.body?.cancel().catch(() => {});
    throw new Error('HTTP ' + response.status);
  }
  const final = new URL(response.url);
  const { targetRules } = await getSettings();
  // Après redirection : toujours https, vers un domaine activé, et pas vers une URL d'action.
  if (final.protocol !== 'https:' || !DLT.targetRule(final.hostname, targetRules)) {
    throw new Error('redirigé vers ' + final.hostname + ' (non activé ou non connecté ?)');
  }
  if (desc.kind === 'web' && DLT.isRiskyUrl(final)) throw new Error('redirigé vers une URL à risque');
  if (desc.kind !== 'web' && !DLT.GOOGLE_HOSTS.includes(final.hostname)) {
    throw new Error('redirigé vers ' + final.hostname + ' (non connecté ?)');
  }
  const type = response.headers.get('content-type') || '';
  if (!/text\/html|application\/xhtml\+xml/i.test(type)) {
    response.body?.cancel().catch(() => {});
    throw new Error('pas une page HTML (' + type + ')');
  }
  const title = DLT.extractTitle(await readHead(response), desc.kind);
  if (!title) throw new Error('titre inutilisable (accès refusé ou page de connexion)');
  return title;
}

async function resolveTitle(href) {
  // Le content script envoie l'URL du lien, mais seul describeLink() décide quoi fetch.
  const desc = DLT.describeLink(href);
  if (!desc) throw new Error('lien non supporté');

  const { targetRules } = await getSettings();
  const rule = DLT.targetRule(desc.host, targetRules);
  if (!rule) throw new Error('domaine non activé : ' + desc.host);
  const allowed = await chrome.permissions.contains({ origins: ['https://' + desc.host + '/*'] });
  if (!allowed) throw new Error('autorisation manquante pour ' + desc.host);

  const failedAt = failures.get(desc.key);
  if (failedAt && Date.now() - failedAt < FAILURE_TTL_MS) throw new Error('échec récent');

  const cached = (await chrome.storage.local.get(desc.key))[desc.key];
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) return cached.title;

  if (!inflight.has(desc.key)) {
    const promise = limited(() => fetchTitle(desc, rule))
      .then(async (title) => {
        await chrome.storage.local.set({ [desc.key]: { title, ts: Date.now() } });
        return title;
      })
      .catch((error) => {
        failures.set(desc.key, Date.now());
        throw error;
      })
      .finally(() => inflight.delete(desc.key));
    inflight.set(desc.key, promise);
  }
  return inflight.get(desc.key);
}

// Écritures de la liste des domaines découverts, une à la fois.
let seenQueue = Promise.resolve();
function recordSeen(page, targets) {
  seenQueue = seenQueue
    .then(async () => {
      const stored = (await chrome.storage.local.get(DISCOVERED_KEY))[DISCOVERED_KEY];
      const next = DLT.recordSeen(stored, page, targets, Date.now());
      await chrome.storage.local.set({ [DISCOVERED_KEY]: next });
    })
    .catch(() => {});
}

function pageHostOf(sender) {
  try {
    const url = new URL(sender.url);
    return /^https?:$/.test(url.protocol) ? url.hostname : '';
  } catch (e) {
    return '';
  }
}

/** Supprime du cache local les titres expirés. */
async function pruneCache() {
  const all = await chrome.storage.local.get(null);
  const now = Date.now();
  const stale = Object.keys(all).filter(
    (key) => key !== DISCOVERED_KEY && all[key] && typeof all[key].ts === 'number' && now - all[key].ts > CACHE_TTL_MS
  );
  if (stale.length) await chrome.storage.local.remove(stale);
}
chrome.runtime.onStartup.addListener(() => {
  pruneCache().catch(() => {});
  rebuildMenus().catch(() => {});
});
chrome.runtime.onInstalled.addListener(() => {
  pruneCache().catch(() => {});
  rebuildMenus().catch(() => {});
});

// --- Menu contextuel (clic droit sur un lien d'un domaine activé) -----------

const IGNORED_KEY = 'ignoredLinks';
const MENU_ITEMS = ['showUrl', 'copyTitle', 'copyMarkdown', 'disableLink', 'disableDomain'];

/** Recrée le menu ; il n'apparaît que sur les liens des domaines cibles activés. */
async function rebuildMenus() {
  const { targetRules } = await getSettings();
  const patterns = DLT.menuPatterns(targetRules);
  await chrome.contextMenus.removeAll();
  if (!patterns.length) return;
  chrome.contextMenus.create({
    id: 'dlt',
    title: chrome.i18n.getMessage('extName'),
    contexts: ['link'],
    targetUrlPatterns: patterns,
  });
  for (const id of MENU_ITEMS) {
    chrome.contextMenus.create({
      id: 'dlt:' + id,
      parentId: 'dlt',
      title: chrome.i18n.getMessage('menu_' + id),
      contexts: ['link'],
      targetUrlPatterns: patterns,
    });
  }
}

async function cachedTitle(desc) {
  const cached = (await chrome.storage.local.get(desc.key))[desc.key];
  return cached && cached.title ? cached.title : null;
}

let offscreenReady = null;
async function copyToClipboard(text) {
  if (!offscreenReady) {
    offscreenReady = chrome.offscreen
      .createDocument({
        url: 'offscreen.html',
        reasons: ['CLIPBOARD'],
        justification: 'Copy a link title chosen from the context menu',
      })
      .catch((error) => {
        // Déjà créé (service worker redémarré) : pas une erreur.
        if (!/single offscreen/i.test(String(error && error.message))) {
          offscreenReady = null;
          throw error;
        }
      });
  }
  await offscreenReady;
  await chrome.runtime.sendMessage({ type: 'dlt:clipboard', text });
}

/** Demande à la frame d'origine de remettre l'URL brute dans les liens concernés. */
function revertInFrame(tab, frameId, key) {
  if (!tab || tab.id === undefined) return;
  chrome.tabs.sendMessage(tab.id, { type: 'dlt:revert', key }, { frameId }, () => void chrome.runtime.lastError);
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const action = String(info.menuItemId).replace(/^dlt:/, '');
  const desc = DLT.describeLink(info.linkUrl || '');
  if (!desc) return;
  const frameId = info.frameId || 0;

  if (action === 'showUrl') {
    // Bascule : URL brute <-> titre, pour ce lien, jusqu'au rechargement de la page.
    chrome.tabs.sendMessage(tab.id, { type: 'dlt:toggle', key: desc.key }, { frameId }, () => void chrome.runtime.lastError);
  } else if (action === 'copyTitle' || action === 'copyMarkdown') {
    const title = await cachedTitle(desc);
    if (!title) return; // titre pas (encore) connu : rien à copier
    await copyToClipboard(action === 'copyTitle' ? title : DLT.markdownLink(title, info.linkUrl));
  } else if (action === 'disableLink') {
    const ignored = (await chrome.storage.local.get(IGNORED_KEY))[IGNORED_KEY];
    await chrome.storage.local.set({ [IGNORED_KEY]: DLT.addIgnored(ignored, desc.key, info.linkUrl, Date.now()) });
    revertInFrame(tab, frameId, desc.key);
  } else if (action === 'disableDomain') {
    const { targetRules } = await getSettings();
    const exact = targetRules.find((r) => r.host === desc.host);
    await chrome.storage.sync.set({
      targetRules: DLT.upsertRule(targetRules, { host: desc.host, enabled: false, cookies: exact ? exact.cookies : false }),
    });
    // L'autorisation n'est retirée que si elle venait d'une règle exacte sur cet hôte (jamais celles du manifest).
    if (exact && !DLT.GOOGLE_HOSTS.includes(desc.host)) {
      chrome.permissions.remove({ origins: [DLT.originFor(desc.host)] }).catch(() => {});
    }
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !message) return false;

  if (message.type === 'dlt:seen' && Array.isArray(message.targets)) {
    // La page hôte vient de Chrome (sender.url), pas du message.
    const targets = message.targets
      .filter((h) => typeof h === 'string' && DLT.normalizeHostPattern(h) === h && DLT.isPublicHostname(h))
      .slice(0, 50);
    recordSeen(pageHostOf(sender), targets);
    return false;
  }

  if (message.type === 'dlt:title' && typeof message.href === 'string') {
    resolveTitle(message.href).then(
      (title) => sendResponse({ title }),
      (error) => sendResponse({ error: String((error && error.message) || error) })
    );
    return true; // réponse asynchrone
  }
  return false;
});
