# Textes pour la fiche Chrome Web Store

Copier-coller dans le Developer Dashboard. Ne fait pas partie du zip.

## Store listing

**Nom** : Link Titles

**Catégorie** : Productivité (à vérifier dans la liste du dashboard)

**Langue** : English

**Description détaillée** (à coller telle quelle) :

```text
Replaces bare links with an icon and the page title: Google Docs, Sheets, Slides, Forms and Drive out of the box, and any site you turn on.

Ever received a link like docs.google.com/spreadsheets/d/1aBcD3fGh1JkLmN… or github.com/acme/api/issues/1287 and had to open it just to know what it is? Link Titles shows the page title instead, like the smart chips in Google Chat. (Formerly "Drive Link Titles".)

Features
• Works on any website: GitHub, Discord, Notion, wikis, webmail…
• Icon by type: Docs, Sheets, Slides, Forms, Drive file or folder
• For Sheets, the tab (gid) and cell range are shown discreetly; the full URL stays in the tooltip
• Only bare links are replaced: a link you wrote with your own text is never modified
• Opt-in for any other site (GitHub, GitLab, Jira…): enable a domain in the options and its bare links show the page title too
• Discovered domains are listed in the options, disabled by default; enable or disable each domain or subdomain
• Exclusion list in the options to disable the extension on specific sites
• Toolbar popup: turn the extension on or off for the current site, and the sites linked from this page
• Right-click menu on a link: show URL / title, copy title, copy as Markdown, turn off for this link or site
• English and French
• Inaccessible document (signed out, no permission): the link stays as is

Privacy
• The title is read directly from Google with your existing Google session, and cached locally for 6 hours
• Other sites are contacted only after you enable them, anonymously unless you allow cookies for that site
• Links that look like actions (logout, delete, unsubscribe, tokens…) and local network addresses are never fetched
• Nothing is sent to the developer or to any third party
• No analytics, no ads, no remote code

Limitation: uses your default Google account.
```

## Privacy tab

**Single purpose** :
Display the title of linked pages (Google Docs/Drive documents and the sites the user turns on) in place of their
raw URLs in web pages, so users can tell links apart without opening them.

**Justification `storage`** :
```text
Stores (1) a local cache of page titles for 6 hours, to avoid repeating requests, (2) the user's enabled/disabled domains set in the options page, and (3) locally, the list of domains seen in bare links, so the user can enable them. Nothing else is stored.
```

**Justification host permissions** (champ « Autorisation d'accès à l'hôte ») :
```text
Host permissions https://docs.google.com/* and https://drive.google.com/*: the background service worker fetches the page of a linked document to read its <title> (the document name), using the user's existing Google session. These are the only hosts contacted by default.

Optional host permission https://*/*: never granted at install. When the user enables a specific domain in the options page, the extension requests permission for that domain only (chrome.permissions.request), to read the <title> of bare links pointing to it.

Content script on http(s)://*/*: a Google Docs/Drive link can appear on any site (issue trackers, chat apps, wikis, webmail), so the script must run on all sites. It only looks at links whose text is the URL itself, and replaces those pointing to enabled domains with an icon and the page title. Users can disable it on specific sites in the options page.
```

**Justification `contextMenus`** :
```text
Adds a right-click menu on links of enabled domains: show the raw URL, copy the title, copy as Markdown, turn off for this link or for this site.
```

**Justification `offscreen`** :
```text
Writes the title chosen in the right-click menu to the clipboard from an offscreen document (reason CLIPBOARD), so the title of a private document is never exposed to the web page.
```

**Justification `activeTab`** :
```text
When the user clicks the toolbar icon, the popup reads the current tab's URL to show and toggle the extension for that site, and lists the domains of bare links found on that page.
```

**Remote code** : Non.

**Données collectées** : cocher « Contenu du site Web » uniquement (liens lus dans les pages, titres mis en cache en local).

**Certifications** : cocher les trois.

**Privacy policy URL** :
```text
https://github.com/atournayre/drive-link-titles/blob/main/PRIVACY.md
```

## Distribution

Visibilité au choix : Public, ou Unlisted (accessible seulement par lien) pour un premier essai.
