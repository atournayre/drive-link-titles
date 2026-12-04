# Drive Link Titles

Extension Chrome (Manifest V3, JS vanilla) : sur tous les sites, remplace les liens auto (texte = URL)
par une icône + le titre de la page.

- **Google Docs / Sheets / Slides / Forms / Drive** : actif par défaut, avec la session Google, icône par type.
  Pour les Sheets, l'onglet (`gid`) et la plage (`range`) s'affichent en discret.
- **N'importe quel autre site** (GitHub, GitLab, Jira…) : opt-in, domaine par domaine, depuis les options.

L'URL complète reste en infobulle.

## Installation

1. `chrome://extensions` → activer le « Mode développeur »
2. « Charger l'extension non empaquetée » → choisir ce dossier
3. Détails de l'extension → « Options » (voir ci-dessous)
4. Le script tourne aussi dans les iframes (Google Chat dans Gmail, par exemple) et re-traite un lien si
   l'application (Discord, React…) le re-rend.

## Options

Syntaxe : `example.com` = cet hôte seulement ; `*.example.com` = l'hôte et ses sous-domaines.
La règle la plus précise l'emporte.

- **Titres récupérés (domaines des liens)** — opt-in. Chaque domaine rencontré dans un lien auto
  s'ajoute à la liste, désactivé. Le cocher demande l'autorisation Chrome pour ce domaine
  (`optional_host_permissions`). Colonne « Cookies » : envoyer la session de l'utilisateur
  (décoché par défaut, coché pour Google).
- **Pages où l'extension s'active** — opt-out. Les sites où des liens auto ont été repérés s'ajoutent
  à la liste ; décocher pour désactiver. Désactivés par défaut : `docs.google.com`, `drive.google.com`.
- Ajout manuel possible dans les deux listes. « Oublier les domaines découverts » vide les listes
  automatiques (les règles cochées/décochées restent).
- Migration : l'ancienne liste `excludedHosts` devient des règles `*.domaine` désactivées.

## Popup (icône de l'extension)

Réglages rapides pour l'onglet en cours (`popup.html`) :

- **Site courant** : activer / désactiver l'extension sur ce site (règle exacte sur l'hôte), avec un bouton
  pour recharger la page.
- **Sites des liens de cette page** : domaines trouvés dans les liens bruts de l'onglet (iframes comprises),
  avec le nombre de liens et un interrupteur par domaine. Activer demande l'autorisation Chrome ; la règle
  est enregistrée avant la demande (qui peut fermer le popup) et annulée si l'autorisation est refusée.
- Bouton ⚙ vers la page d'options complète.

Le popup interroge chaque frame (`dlt:collect`), qui répond par son propre message (`dlt:frameInfo`).
Permission `activeTab` : lire l'URL de l'onglet au clic sur l'icône, sans accès permanent.

## Menu contextuel

Clic droit sur un lien d'un domaine activé → « Drive Link Titles » :

- **Afficher l'URL / le titre** : bascule ce lien entre l'URL brute et le titre (jusqu'au rechargement de
  la page).
- **Copier le titre** / **Copier en Markdown** (`[titre](url)`) : utilise le titre en cache ; rien n'est copié
  si le titre n'a pas encore été récupéré. La copie passe par un document hors écran (`offscreen.html`),
  jamais par la page, qui pourrait sinon lire le titre d'un document privé.
- **Désactiver pour ce lien** : URL mémorisée dans `chrome.storage.local` (`ignoredLinks`), visible et
  réactivable dans l'onglet « Liens désactivés » des options.
- **Désactiver pour ce domaine** : passe la règle cible de cet hôte à « off » ; les liens déjà réécrits
  reviennent à l'URL brute dans les onglets ouverts.

Le menu n'apparaît que sur les liens des domaines activés (`targetUrlPatterns`), y compris un lien de ces
domaines que l'extension n'a pas réécrit (texte écrit à la main).

## Langues

Interface et fiche manifest traduites via `chrome.i18n` : `_locales/en` (par défaut) et `_locales/fr`.
Ajouter une langue = copier `_locales/en/messages.json` dans `_locales/<code>/` et traduire les `message`.

## Fonctionnement

- Le content script (`content.js`) repère les liens dont le texte est une URL vers le même hôte que le lien.
  Un lien `[texte](url)` écrit à la main n'est jamais modifié. Un lien vers un domaine non activé n'est
  pas touché.
- Un lien déjà mis en forme par le site n'est pas touché non plus : image/SVG dans le lien, attributs
  `data-hovercard-*` / `data-mention` / `data-preview`…, classes `issue-link`, `mention`, `smart-link`,
  `chip`, `card`, `embed`, `unfurl`… (`isSiteFormatted()` dans `lib.js`).
- Le service worker (`background.js`) fait un GET, lit le début du HTML jusqu'à `</title>`, puis coupe
  le flux. Résultat en cache 6 h (`chrome.storage.local`), entrées expirées purgées au démarrage.
- Il ne fetch que ce que `describeLink()` (`lib.js`) accepte, jamais l'URL envoyée par la page telle quelle.
- Page inaccessible (non connecté, pas les droits, supprimée) : le lien reste tel quel.

## GET avec effet de bord

Lire un `<title>` impose une vraie requête GET (le serveur la traite en entier, même si le flux est coupé).
Un site qui ne respecte pas la RFC 9110 (GET « safe ») peut agir sur ce GET. Garde-fous :

- Opt-in par domaine + autorisation Chrome explicite.
- Requête anonyme par défaut (`credentials: 'omit'`), cookies seulement si coché pour ce domaine.
- HTTPS uniquement, port par défaut, pas d'identifiants dans l'URL.
- Jamais d'IP littérale, `localhost`, ni suffixe local (`.local`, `.internal`, `.lan`…).
- URLs « d'action » ignorées : mots (`logout`, `delete`, `unsubscribe`, `confirm`, `token`, `reset`,
  `invite`, `download`, `checkout`…) ou paramètres (`code`, `token`, `sig`, `state`…). Heuristique :
  réduit le risque, ne le supprime pas.
- Après redirection : l'URL finale doit être en https, sur un domaine activé, et pas une URL d'action.
  La requête de redirection elle-même est déjà partie (limite connue).
- Seules les réponses `text/html` sont lues.

## Sécurité (extension active sur tous les sites)

Une page quelconque peut contenir un lien dont elle connaît l'URL. Pour qu'elle n'apprenne rien :

- Tout le contenu du lien vit dans un shadow root **fermé** : `innerText`, `textContent` et `shadowRoot` ne
  montrent rien à la page, que la cible soit accessible ou non.
- Aucun attribut ni classe ajouté qui indiquerait « résolu » (l'état est gardé dans le content script).
- Limite connue : la page peut encore mesurer la taille du lien (`getBoundingClientRect`) et en déduire
  grossièrement si un titre a été affiché, ou si le domaine est activé. Pour l'éviter, désactiver les sites
  non fiables.
- Résolution DNS non vérifiée : un domaine public activé qui pointe vers une IP privée sera contacté.

## Limites connues

- Compte Google par défaut uniquement (un lien `/u/1/` est lu avec le compte par défaut).
- Sites dont le titre est rendu en JS (SPA) : le `<title>` du HTML initial est générique ou absent.
- Désactiver une page hôte s'applique aux pages ouvertes après le changement ; activer un domaine cible
  s'applique tout de suite aux onglets ouverts.

## Tests

```bash
node --test 'test/*.test.js'
```
