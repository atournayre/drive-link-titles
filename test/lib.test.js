'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseLink,
  decodeEntities,
  extractTitle,
  describeSuffix,
  isBareUrlText,
  isSiteFormatted,
  describeLink,
  isPublicHostname,
  normalizeHostPattern,
  findRule,
  isPageEnabled,
  targetRule,
  originFor,
  settingsFrom,
  upsertRule,
  recordSeen,
  menuPatterns,
  markdownLink,
  addIgnored,
} = require('../lib.js');

const ID = '1fEWCfF9GtPp-NS5CCpDnw0Odmg5j_Jas1IV4Orndo2U';

test('parseLink : Sheets avec gid et range dans le hash', () => {
  const d = parseLink(`https://docs.google.com/spreadsheets/d/${ID}/edit?gid=537543365#gid=537543365&range=A4`);
  assert.equal(d.kind, 'sheets');
  assert.equal(d.id, ID);
  assert.equal(d.key, `sheets:${ID}`);
  assert.equal(d.gid, '537543365');
  assert.equal(d.range, 'A4');
  assert.equal(d.fetchUrl, `https://docs.google.com/spreadsheets/d/${ID}/edit`);
});

test('parseLink : deux liens vers le même fichier ont la même clé', () => {
  const a = parseLink(`https://docs.google.com/spreadsheets/d/${ID}/edit?gid=0#gid=0&range=A1`);
  const b = parseLink(`https://docs.google.com/spreadsheets/d/${ID}/edit?gid=537543365#gid=537543365&range=A4`);
  assert.equal(a.key, b.key);
  assert.notEqual(a.gid, b.gid);
});

test('parseLink : Docs, Slides, compte /u/1/', () => {
  assert.equal(parseLink(`https://docs.google.com/document/d/${ID}/edit`).kind, 'docs');
  assert.equal(parseLink(`https://docs.google.com/presentation/d/${ID}/edit`).kind, 'slides');
  const d = parseLink(`https://docs.google.com/spreadsheets/u/1/d/${ID}/edit`);
  assert.equal(d.id, ID);
  assert.equal(d.fetchUrl, `https://docs.google.com/spreadsheets/d/${ID}/edit`);
});

test('parseLink : Forms publié (/d/e/)', () => {
  const d = parseLink(`https://docs.google.com/forms/d/e/${ID}/viewform`);
  assert.equal(d.kind, 'forms');
  assert.equal(d.key, `forms:e-${ID}`);
  assert.equal(d.fetchUrl, `https://docs.google.com/forms/d/e/${ID}/viewform`);
});

test('parseLink : Drive fichier, dossier, open?id=', () => {
  assert.equal(parseLink(`https://drive.google.com/file/d/${ID}/view?usp=sharing`).kind, 'file');
  const folder = parseLink(`https://drive.google.com/drive/u/0/folders/${ID}`);
  assert.equal(folder.kind, 'folder');
  assert.equal(folder.fetchUrl, `https://drive.google.com/drive/folders/${ID}`);
  assert.equal(parseLink(`https://drive.google.com/open?id=${ID}`).kind, 'file');
  assert.equal(parseLink(`https://docs.google.com/open?id=${ID}`).kind, 'file');
});

test('parseLink : rejette ce qui n\'est pas supporté ou suspect', () => {
  assert.equal(parseLink('http://docs.google.com/document/d/' + ID), null); // pas https
  assert.equal(parseLink('https://evil.example.com/document/d/' + ID), null);
  assert.equal(parseLink('https://docs.google.com.evil.example/document/d/' + ID), null);
  assert.equal(parseLink('https://docs.google.com/document/d/short'), null);
  assert.equal(parseLink('https://docs.google.com/'), null);
  assert.equal(parseLink('pas une url'), null);
  assert.equal(parseLink('https://github.com/foo/bar'), null);
});

test('parseLink : fetchUrl ne contient jamais de query ni de hash du lien d\'origine', () => {
  const d = parseLink(`https://docs.google.com/document/d/${ID}/edit?usp=sharing&x=<script>#evil`);
  assert.equal(d.fetchUrl, `https://docs.google.com/document/d/${ID}/edit`);
});

test('decodeEntities', () => {
  assert.equal(decodeEntities('Bon &amp; Pay &#39;x&#39; &quot;y&quot; &#x27;z&#x27; &lt;b&gt;'), `Bon & Pay 'x' "y" 'z' <b>`);
  assert.equal(decodeEntities('&inconnu; &#xZZ;'), '&inconnu; &#xZZ;');
});

test('extractTitle : retire le suffixe produit', () => {
  assert.equal(extractTitle('<html><head><title>Quarterly report - Google Sheets</title>'), 'Quarterly report');
  assert.equal(extractTitle('<title>Mon dossier - Google Drive</title>'), 'Mon dossier');
  assert.equal(extractTitle('<title>Spec &amp; plan - Google Docs</title>'), 'Spec & plan');
  assert.equal(extractTitle('<title>\n  Titre\n  multi-ligne - Google Slides\n</title>'), 'Titre multi-ligne');
});

test('extractTitle : garde un tiret qui fait partie du nom', () => {
  assert.equal(extractTitle('<title>Plan - V2 - Google Docs</title>'), 'Plan - V2');
});

test('extractTitle : null si connexion, erreur, accès refusé ou titre vide', () => {
  assert.equal(extractTitle('<title>Sign in - Google Accounts</title>'), null);
  assert.equal(extractTitle('<title>Connexion – Comptes Google</title>'), null);
  assert.equal(extractTitle('<title>Error 404 (Not Found)!!1</title>'), null);
  assert.equal(extractTitle('<title>Google Docs</title>'), null);
  assert.equal(extractTitle('<title> - Google Sheets</title>'), null);
  assert.equal(extractTitle('<html>pas de titre</html>'), null);
});

test('describeSuffix', () => {
  assert.equal(describeSuffix({ gid: '537543365', range: 'A4' }), 'gid 537543365 · A4');
  assert.equal(describeSuffix({ gid: '0', range: '' }), 'gid 0');
  assert.equal(describeSuffix({ gid: '', range: '' }), '');
});

test('isBareUrlText : seulement les liens auto, même hôte', () => {
  const href = `https://docs.google.com/document/d/${ID}/edit`;
  assert.equal(isBareUrlText(`  ${href} `, href), true);
  assert.equal(isBareUrlText('https://github.com/foo/…', 'https://github.com/foo/bar/issues/1'), true);
  assert.equal(isBareUrlText('The report', href), false);
  assert.equal(isBareUrlText('https://github.com/foo', href), false); // texte trompeur
  assert.equal(isBareUrlText('voir https://github.com/foo', 'https://github.com/foo'), false);
});

test('describeLink : Google garde le parsing dédié', () => {
  const d = describeLink(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=3`);
  assert.equal(d.kind, 'sheets');
  assert.equal(d.host, 'docs.google.com');
  assert.equal(describeLink('https://docs.google.com/'), null);
});

test('describeLink : lien web générique, sans hash', () => {
  const d = describeLink('https://github.com/foo/bar/issues/12?x=1#comment');
  assert.equal(d.kind, 'web');
  assert.equal(d.host, 'github.com');
  assert.equal(d.fetchUrl, 'https://github.com/foo/bar/issues/12?x=1');
  assert.equal(d.key, 'url:https://github.com/foo/bar/issues/12?x=1');
  assert.equal(describeLink('https://github.com/foo/bar/commit/' + 'a'.repeat(40)).kind, 'web');
});

test('describeLink : refuse http, port, identifiants, réseau local', () => {
  assert.equal(describeLink('http://github.com/foo'), null);
  assert.equal(describeLink('https://github.com:8443/foo'), null);
  assert.equal(describeLink('https://user:pw@github.com/foo'), null);
  assert.equal(describeLink('https://localhost/foo'), null);
  assert.equal(describeLink('https://192.168.1.1/admin'), null);
  assert.equal(describeLink('https://[::1]/'), null);
  assert.equal(describeLink('https://nas.local/'), null);
  assert.equal(describeLink('https://intranet/'), null);
  assert.equal(describeLink('pas une url'), null);
});

test('describeLink : refuse les URLs qui ressemblent à une action', () => {
  for (const url of [
    'https://example.com/logout',
    'https://example.com/account/sign-out',
    'https://example.com/unsubscribe?id=1',
    'https://example.com/items/42/delete',
    'https://example.com/email/confirm/abc',
    'https://example.com/password/reset/xyz',
    'https://example.com/invite/abc',
    'https://example.com/p?token=abc',
    'https://example.com/cb?code=abc&state=xyz',
    'https://example.com/a?action=Delete',
    'https://example.com/%64elete',
  ]) {
    assert.equal(describeLink(url), null, url);
  }
  // pas de faux positifs sur des mots qui contiennent un mot à risque
  assert.notEqual(describeLink('https://example.com/authors/jane'), null);
  assert.notEqual(describeLink('https://example.com/blog/removal-of-x'), null);
});

test('isPublicHostname', () => {
  assert.equal(isPublicHostname('github.com'), true);
  assert.equal(isPublicHostname('10.0.0.1'), false);
  assert.equal(isPublicHostname('app.localhost'), false);
  assert.equal(isPublicHostname('srv.internal'), false);
});

test('extractTitle : générique, garde le titre tel quel', () => {
  assert.equal(
    extractTitle('<title>Fix crash · Issue #12 · foo/bar · GitHub</title>', 'web'),
    'Fix crash · Issue #12 · foo/bar · GitHub'
  );
  assert.equal(extractTitle('<title>Docs - Google Docs</title>', 'web'), 'Docs - Google Docs');
  assert.equal(extractTitle('<title>Just a moment...</title>', 'web'), null);
  assert.equal(extractTitle('<title>Sign in to GitHub · GitHub</title>', 'web'), null);
  assert.equal(extractTitle('<title> </title>', 'web'), null);
  assert.equal(extractTitle(`<title>${'x'.repeat(1000)}</title>`, 'web').length, 300);
});

test('normalizeHostPattern', () => {
  assert.equal(normalizeHostPattern('Example.com'), 'example.com');
  assert.equal(normalizeHostPattern('https://www.foo.org/chemin?x=1'), 'www.foo.org');
  assert.equal(normalizeHostPattern('*.bar.net'), '*.bar.net');
  assert.equal(normalizeHostPattern('localhost:3000  # port ignoré'), 'localhost');
  assert.equal(normalizeHostPattern('café.fr'), 'xn--caf-dma.fr');
  assert.equal(normalizeHostPattern(''), null);
  assert.equal(normalizeHostPattern('# commentaire'), null);
  assert.equal(normalizeHostPattern('a b'), null);
});

test('findRule : exact avant joker, joker le plus long', () => {
  const rules = [
    { host: '*.example.com', enabled: true },
    { host: '*.api.example.com', enabled: false },
    { host: 'v2.api.example.com', enabled: true },
  ];
  assert.equal(findRule('example.com', rules).host, '*.example.com');
  assert.equal(findRule('www.example.com', rules).host, '*.example.com');
  assert.equal(findRule('x.api.example.com', rules).host, '*.api.example.com');
  assert.equal(findRule('v2.api.example.com', rules).host, 'v2.api.example.com');
  assert.equal(findRule('notexample.com', rules), null);
  assert.equal(findRule('example.com.evil.net', rules), null);
});

test('pages : opt-out ; cibles : opt-in', () => {
  const { pageRules, targetRules } = settingsFrom({});
  assert.equal(isPageEnabled('github.com', pageRules), true);
  assert.equal(isPageEnabled('docs.google.com', pageRules), false);
  assert.equal(targetRule('github.com', targetRules), null);
  assert.equal(targetRule('docs.google.com', targetRules).cookies, true);
  assert.equal(targetRule('x.github.com', [{ host: 'github.com', enabled: true }]), null);
  assert.equal(targetRule('x.github.com', [{ host: '*.github.com', enabled: true }]).host, '*.github.com');
});

test('settingsFrom : migre l\'ancien excludedHosts', () => {
  const { pageRules, targetRules } = settingsFrom({ excludedHosts: ['slack.com', 'docs.google.com'] });
  assert.deepEqual(pageRules, [
    { host: '*.slack.com', enabled: false },
    { host: '*.docs.google.com', enabled: false },
  ]);
  assert.equal(isPageEnabled('app.slack.com', pageRules), false);
  assert.equal(targetRule('drive.google.com', targetRules).enabled, true);
});

test('settingsFrom : nettoie les règles stockées', () => {
  const { targetRules } = settingsFrom({
    targetRules: [{ host: 'GitHub.com', enabled: true }, { host: 'github.com', enabled: false }, { host: 42 }, null],
  });
  assert.deepEqual(targetRules, [{ host: 'github.com', enabled: true, cookies: false }]);
});

test('upsertRule', () => {
  const rules = upsertRule([{ host: 'a.com', enabled: false }], { host: 'a.com', enabled: true });
  assert.deepEqual(rules, [{ host: 'a.com', enabled: true }]);
  assert.equal(upsertRule(rules, { host: 'b.com', enabled: false }).length, 2);
});

test('originFor', () => {
  assert.equal(originFor('github.com'), 'https://github.com/*');
  assert.equal(originFor('*.example.com'), 'https://*.example.com/*');
});

test('recordSeen : compte et plafonne', () => {
  let d = recordSeen(undefined, 'chat.example.com', ['github.com', 'gitlab.com'], 1);
  d = recordSeen(d, 'chat.example.com', ['github.com'], 2);
  assert.deepEqual(d.pages['chat.example.com'], { count: 2, last: 2 });
  assert.deepEqual(d.targets['github.com'], { count: 2, last: 2 });
  assert.equal(d.targets['gitlab.com'].count, 1);
  assert.deepEqual(recordSeen(d, '', [], 3).pages, d.pages);
  let big = {};
  for (let i = 0; i < 600; i++) big = recordSeen(big, '', ['h' + i + '.com'], i);
  assert.equal(Object.keys(big.targets).length, 500);
  assert.equal(big.targets['h0.com'], undefined);
  assert.notEqual(big.targets['h599.com'], undefined);
});

test('isSiteFormatted : laisse les liens déjà mis en forme par le site', () => {
  // GitHub : référence d'issue/PR rendue avec icône et titre
  assert.equal(isSiteFormatted({ className: 'issue-link js-issue-link', attributeNames: ['href', 'data-hovercard-type'] }), true);
  assert.equal(isSiteFormatted({ className: '', attributeNames: ['href', 'data-hovercard-url'] }), true);
  assert.equal(isSiteFormatted({ className: 'user-mention', attributeNames: ['href'] }), true);
  assert.equal(isSiteFormatted({ className: 'smart-link', attributeNames: [] }), true);
  assert.equal(isSiteFormatted({ className: 'Link--primary', attributeNames: ['href'], hasMedia: true }), true);
  // lien auto ordinaire
  assert.equal(isSiteFormatted({ className: '', attributeNames: ['href', 'rel', 'target'] }), false);
  assert.equal(isSiteFormatted({ className: 'anchor-1X4H4q', attributeNames: ['href', 'title'] }), false);
  assert.equal(isSiteFormatted({ className: 'cardinal', attributeNames: [] }), false);
});

test('menuPatterns : seulement les domaines cibles activés', () => {
  assert.deepEqual(
    menuPatterns([
      { host: 'github.com', enabled: true },
      { host: '*.atlassian.net', enabled: true },
      { host: 'gitlab.com', enabled: false },
    ]),
    ['https://github.com/*', 'https://*.atlassian.net/*']
  );
  assert.deepEqual(menuPatterns([]), []);
});

test('markdownLink : échappe titre et URL', () => {
  assert.equal(markdownLink('Fix #12', 'https://github.com/a/b/issues/12'), '[Fix #12](https://github.com/a/b/issues/12)');
  assert.equal(markdownLink('a [b] \\ c', 'https://x.com/a (1)'), '[a \\[b\\] \\\\ c](https://x.com/a%20%281%29)');
});

test('addIgnored : ajoute et plafonne', () => {
  let ignored = addIgnored(undefined, 'url:https://a.com/', 'https://a.com/#x', 1);
  assert.deepEqual(ignored['url:https://a.com/'], { url: 'https://a.com/#x', ts: 1 });
  for (let i = 0; i < 1100; i++) ignored = addIgnored(ignored, 'k' + i, 'https://a.com/' + i, i + 2);
  assert.equal(Object.keys(ignored).length, 1000);
  assert.equal(ignored['url:https://a.com/'], undefined);
  assert.notEqual(ignored.k1099, undefined);
});
