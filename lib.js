/**
 * Fonctions pures partagées entre le content script, le service worker, la page d'options et les tests (node).
 */
(function (root) {
  'use strict';

  const ID = '([\\w-]{10,})';
  const DOC_PATH = new RegExp(
    '^/(document|spreadsheets|presentation|forms)(?:/u/\\d+)?/d/(e/)?' + ID
  );
  const DRIVE_FILE_PATH = new RegExp('^(?:/u/\\d+)?/file(?:/u/\\d+)?/d/' + ID);
  const DRIVE_FOLDER_PATH = new RegExp('^/drive(?:/u/\\d+)?/folders/' + ID);
  const OPEN_ID = new RegExp('^' + ID + '$');

  const GOOGLE_HOSTS = ['docs.google.com', 'drive.google.com'];

  const DOC_KINDS = {
    document: 'docs',
    spreadsheets: 'sheets',
    presentation: 'slides',
    forms: 'forms',
  };

  /**
   * Analyse une URL Google Docs/Drive.
   * Retourne null si ce n'est pas un lien reconnu. fetchUrl est reconstruit
   * ici (jamais pris tel quel) : le service worker ne fetch que ces URLs-là.
   */
  function parseLink(href) {
    let url;
    try {
      url = new URL(href);
    } catch (e) {
      return null;
    }
    if (url.protocol !== 'https:') return null;

    const params = new URLSearchParams(url.hash.replace(/^#/, ''));
    const gid = url.searchParams.get('gid') || params.get('gid') || '';
    const range = url.searchParams.get('range') || params.get('range') || '';
    const make = (kind, id, fetchUrl) => ({
      kind,
      id,
      key: kind + ':' + id,
      fetchUrl,
      host: url.hostname,
      gid,
      range,
    });

    let m;
    if (url.hostname === 'docs.google.com') {
      if ((m = DOC_PATH.exec(url.pathname))) {
        const kind = DOC_KINDS[m[1]];
        const published = m[2] ? 'e/' : '';
        const tail = published ? 'viewform' : 'edit';
        return make(
          kind,
          (published ? 'e-' : '') + m[3],
          'https://docs.google.com/' + m[1] + '/d/' + published + m[3] + '/' + tail
        );
      }
      if (url.pathname === '/open' && OPEN_ID.test(url.searchParams.get('id') || '')) {
        const id = url.searchParams.get('id');
        return make('file', id, 'https://drive.google.com/file/d/' + id + '/view');
      }
      return null;
    }

    if (url.hostname === 'drive.google.com') {
      if ((m = DRIVE_FILE_PATH.exec(url.pathname))) {
        return make('file', m[1], 'https://drive.google.com/file/d/' + m[1] + '/view');
      }
      if ((m = DRIVE_FOLDER_PATH.exec(url.pathname))) {
        return make('folder', m[1], 'https://drive.google.com/drive/folders/' + m[1]);
      }
      if (url.pathname === '/open' && OPEN_ID.test(url.searchParams.get('id') || '')) {
        const id = url.searchParams.get('id');
        return make('file', id, 'https://drive.google.com/file/d/' + id + '/view');
      }
    }
    return null;
  }

  // Hôtes jamais contactés : réseau local, noms internes, IP littérales.
  const PRIVATE_SUFFIX = /\.(localhost|local|internal|intranet|lan|home|corp|test|example|invalid|home\.arpa)$/;
  const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

  /** Nom d'hôte public plausible (au moins un point, pas une IP, pas un suffixe réservé/local). */
  function isPublicHostname(host) {
    const h = String(host).toLowerCase();
    if (!h.includes('.') || h.startsWith('[') || IPV4.test(h)) return false;
    return !PRIVATE_SUFFIX.test(h);
  }

  // Mots qui signalent un GET avec effet de bord (déconnexion, suppression, jeton à usage unique…).
  // Heuristique : réduit le risque, ne le supprime pas. D'où l'opt-in par domaine.
  const RISKY_WORDS = new RegExp(
    '(?:^|[^a-z])(' +
      [
        'log-?out', 'log-?off', 'sign-?out', 'sign-?off', 'log-?in', 'sign-?in', 'sign-?up', 'register',
        'unsubscribe', 'subscribe', 'opt-?out', 'opt-?in',
        'delete', 'remove', 'destroy', 'purge', 'cancel', 'revoke', 'disable', 'enable',
        'confirm', 'confirmation', 'verify', 'verification', 'validate', 'activate', 'activation',
        'approve', 'reject', 'accept', 'decline', 'invite', 'invitation', 'join', 'claim', 'redeem', 'unlock',
        'reset', 'magic', 'token', 'otp', 'password', 'passwd', 'auth', 'oauth', 'oauth2', 'callback', 'sso', 'saml',
        'download', 'export', 'vote', 'like', 'follow', 'unfollow',
        'pay', 'payment', 'checkout', 'purchase', 'buy', 'cart',
      ].join('|') +
      ')(?:[^a-z]|$)',
    'i'
  );
  const RISKY_PARAMS = /^(code|key|sig|signature|state|nonce|ticket|session|sid|token|auth|otp|hash|secret|apikey|api_key|access_token)$/i;

  /** L'URL ressemble-t-elle à une action plutôt qu'à une page à lire ? */
  function isRiskyUrl(url) {
    let text = url.pathname + url.search;
    try {
      text = decodeURIComponent(text);
    } catch (e) {
      // encodage invalide : on teste la forme brute
    }
    if (RISKY_WORDS.test(text)) return true;
    for (const name of url.searchParams.keys()) if (RISKY_PARAMS.test(name)) return true;
    return false;
  }

  /**
   * Décrit n'importe quel lien : Google (parsing dédié) ou page web générique.
   * Retourne null si le lien ne doit jamais être fetché (pas https, réseau local, URL à risque…).
   */
  function describeLink(href) {
    let url;
    try {
      url = new URL(href);
    } catch (e) {
      return null;
    }
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase();
    if (GOOGLE_HOSTS.includes(host)) return parseLink(href);
    if (!isPublicHostname(host) || isRiskyUrl(url)) return null;
    url.hash = '';
    const fetchUrl = url.href;
    return { kind: 'web', id: fetchUrl, key: 'url:' + fetchUrl, fetchUrl, host, gid: '', range: '' };
  }

  const NAMED_ENTITIES = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
  };

  function decodeEntities(text) {
    return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body) => {
      if (body[0] === '#') {
        const code = body[1].toLowerCase() === 'x' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
        try {
          return String.fromCodePoint(code);
        } catch (e) {
          return whole;
        }
      }
      const named = NAMED_ENTITIES[body.toLowerCase()];
      return named === undefined ? whole : named;
    });
  }

  const PRODUCT_SUFFIX =
    /(?:^|\s+)[-–—]\s+Google\s+(?:Docs|Sheets|Slides|Forms|Drive|Documents|Feuilles de calcul|Présentations|Formulaires)\s*$/i;

  // Titres renvoyés quand on n'a pas accès à la page : on ne les affiche pas.
  const UNUSABLE_TITLE =
    /^(sign in|log in|login|connexion|se connecter|google accounts|comptes google|error|erreur|not found|page not found|page introuvable|404|403|forbidden|request access|demander l.acc[eè]s|acc[eè]s refus[eé]|access denied|just a moment|attention required|redirecting|un instant)\b/i;

  const MAX_TITLE_LENGTH = 300;

  /**
   * Extrait le titre depuis le début du HTML.
   * Retourne null si pas de <title> ou si c'est une page de connexion / d'erreur.
   */
  function extractTitle(html, kind) {
    const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
    if (!m) return null;
    const raw = decodeEntities(m[1]).replace(/\s+/g, ' ').trim();
    if (UNUSABLE_TITLE.test(raw)) return null;
    if (kind === 'web') return raw ? raw.slice(0, MAX_TITLE_LENGTH) : null;
    const title = raw.replace(PRODUCT_SUFFIX, '').trim();
    if (!title || /^google\s+(docs|sheets|slides|forms|drive)$/i.test(title)) return null;
    return title;
  }

  /** Texte discret affiché après le titre : onglet (gid) et plage de cellules. */
  function describeSuffix(desc) {
    const parts = [];
    if (desc.gid) parts.push('gid ' + desc.gid);
    if (desc.range) parts.push(desc.range);
    return parts.join(' · ');
  }

  /** Le texte du lien est-il lui-même une URL vers le même hôte ? (= lien auto, pas un texte écrit à la main) */
  function isBareUrlText(text, href) {
    const t = text.trim();
    if (!/^https?:\/\/\S+$/i.test(t)) return false;
    try {
      return new URL(t).hostname === new URL(href).hostname;
    } catch (e) {
      return false;
    }
  }

  // Liens que le site a déjà mis en forme (GitHub : issue/PR avec icône et titre, mentions, cartes d'aperçu…).
  const SITE_FORMATTED_CLASS = /(?:^|[\s_-])(issue-link|mention|smart-?link|link-?preview|preview|chip|embed|unfurl|card|hovercard)(?:$|[\s_-])/i;
  const SITE_FORMATTED_ATTR = /^data-(hovercard|mention|preview|card|embed|unfurl|smart-?link|inline-card)/i;

  /**
   * Le site a-t-il déjà mis ce lien en forme ? Si oui, on n'y touche pas.
   * info = { className, attributeNames, hasMedia } (extrait du DOM par le content script).
   */
  function isSiteFormatted(info) {
    if (info.hasMedia) return true;
    if (SITE_FORMATTED_CLASS.test(info.className || '')) return true;
    return (info.attributeNames || []).some((name) => SITE_FORMATTED_ATTR.test(name));
  }

  /**
   * Saisie utilisateur -> motif d'hôte normalisé, ou null.
   * "example.com" = cet hôte seulement ; "*.example.com" = l'hôte et tous ses sous-domaines.
   * Accepte "https://", chemin, port ; convertit les domaines accentués en punycode.
   */
  function normalizeHostPattern(input) {
    let text = String(input).replace(/#.*/, '').trim().toLowerCase();
    if (!text) return null;
    text = text.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
    const wildcard = text.startsWith('*.');
    if (wildcard) text = text.slice(2);
    text = text.replace(/[/:?#].*$/, '');
    let host;
    try {
      host = new URL('https://' + text).hostname;
    } catch (e) {
      return null;
    }
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(host)) return null;
    return (wildcard ? '*.' : '') + host;
  }

  function patternMatches(host, pattern) {
    const h = host.toLowerCase();
    if (pattern.startsWith('*.')) {
      const base = pattern.slice(2);
      return h === base || h.endsWith('.' + base);
    }
    return h === pattern;
  }

  /** Règle la plus précise qui s'applique à l'hôte : exacte, puis le joker le plus long. */
  function findRule(host, rules) {
    let best = null;
    for (const rule of rules) {
      if (!patternMatches(host, rule.host)) continue;
      if (!best) best = rule;
      else if (!rule.host.startsWith('*.') && best.host.startsWith('*.')) best = rule;
      else if (rule.host.startsWith('*.') === best.host.startsWith('*.') && rule.host.length > best.host.length) best = rule;
    }
    return best;
  }

  /** Pages hôtes : opt-out (actif sauf règle contraire). */
  function isPageEnabled(host, pageRules) {
    const rule = findRule(host, pageRules);
    return rule ? rule.enabled : true;
  }

  /** Domaines cibles : opt-in. Retourne la règle active, sinon null. */
  function targetRule(host, targetRules) {
    const rule = findRule(host, targetRules);
    return rule && rule.enabled ? rule : null;
  }

  /** Motif de permission Chrome pour une règle cible. */
  function originFor(pattern) {
    return 'https://' + pattern + '/*';
  }

  const DEFAULT_PAGE_RULES = [
    { host: 'docs.google.com', enabled: false },
    { host: 'drive.google.com', enabled: false },
  ];
  const DEFAULT_TARGET_RULES = [
    { host: 'docs.google.com', enabled: true, cookies: true },
    { host: 'drive.google.com', enabled: true, cookies: true },
  ];

  function cleanRules(list, withCookies) {
    const seen = new Set();
    const out = [];
    for (const item of list) {
      if (!item || typeof item.host !== 'string') continue;
      const host = normalizeHostPattern(item.host);
      if (!host || seen.has(host)) continue;
      seen.add(host);
      const rule = { host, enabled: item.enabled === true };
      if (withCookies) rule.cookies = item.cookies === true;
      out.push(rule);
    }
    return out;
  }

  /**
   * Contenu de chrome.storage.sync -> réglages.
   * Migre l'ancien format (excludedHosts : liste de domaines exclus, sous-domaines compris).
   */
  function settingsFrom(stored) {
    const s = stored || {};
    let pageRules;
    if (Array.isArray(s.pageRules)) pageRules = cleanRules(s.pageRules, false);
    else if (Array.isArray(s.excludedHosts)) {
      pageRules = cleanRules(
        s.excludedHosts.map((h) => ({ host: '*.' + String(h).replace(/^\*\./, ''), enabled: false })),
        false
      );
    } else pageRules = DEFAULT_PAGE_RULES.map((r) => ({ ...r }));
    const targetRules = Array.isArray(s.targetRules)
      ? cleanRules(s.targetRules, true)
      : DEFAULT_TARGET_RULES.map((r) => ({ ...r }));
    return { pageRules, targetRules };
  }

  /** Remplace (ou ajoute) la règle d'un hôte. */
  function upsertRule(rules, rule) {
    const others = rules.filter((r) => r.host !== rule.host);
    return [...others, rule];
  }

  const MAX_DISCOVERED = 500;

  function bump(map, host, now) {
    const entry = map[host] || { count: 0, last: 0 };
    map[host] = { count: entry.count + 1, last: now };
  }

  function capped(map) {
    const hosts = Object.keys(map);
    if (hosts.length <= MAX_DISCOVERED) return map;
    hosts.sort((a, b) => map[b].last - map[a].last);
    const out = {};
    for (const h of hosts.slice(0, MAX_DISCOVERED)) out[h] = map[h];
    return out;
  }

  /** Enregistre les hôtes vus (page où des liens ont été trouvés, domaines cibles de ces liens). */
  function recordSeen(discovered, page, targets, now) {
    const d = discovered || {};
    const pages = { ...(d.pages || {}) };
    const tgts = { ...(d.targets || {}) };
    if (page) bump(pages, page, now);
    for (const t of targets) bump(tgts, t, now);
    return { pages: capped(pages), targets: capped(tgts) };
  }

  /** Motifs d'URL des liens qui reçoivent le menu contextuel : domaines cibles activés. */
  function menuPatterns(targetRules) {
    return targetRules.filter((r) => r.enabled).map((r) => originFor(r.host));
  }

  /** [titre](url) en Markdown, crochets et parenthèses échappés. */
  function markdownLink(title, url) {
    const text = String(title).replace(/([\\[\]])/g, '\\$1');
    const href = String(url).replace(/[()\s]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
    return '[' + text + '](' + href + ')';
  }

  const MAX_IGNORED = 1000;

  /** Ajoute un lien à la liste des liens désactivés (clé describeLink), plafonnée. */
  function addIgnored(ignored, key, url, now) {
    const next = { ...(ignored || {}), [key]: { url, ts: now } };
    const keys = Object.keys(next);
    if (keys.length <= MAX_IGNORED) return next;
    keys.sort((a, b) => next[b].ts - next[a].ts);
    const out = {};
    for (const k of keys.slice(0, MAX_IGNORED)) out[k] = next[k];
    return out;
  }

  const api = {
    GOOGLE_HOSTS,
    parseLink,
    describeLink,
    isPublicHostname,
    isRiskyUrl,
    decodeEntities,
    extractTitle,
    describeSuffix,
    isBareUrlText,
    isSiteFormatted,
    normalizeHostPattern,
    findRule,
    isPageEnabled,
    targetRule,
    originFor,
    DEFAULT_PAGE_RULES,
    DEFAULT_TARGET_RULES,
    settingsFrom,
    upsertRule,
    recordSeen,
    menuPatterns,
    markdownLink,
    addIgnored,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DLT = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
