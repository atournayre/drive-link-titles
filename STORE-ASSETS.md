# Visuels Chrome Web Store — prompts

Prompts à donner à une IA d'images. Ils sont en anglais, car ces modèles suivent mieux l'anglais.
Ne fait pas partie du zip.

## Identité commune

À coller au début de chaque prompt, pour que l'icône, la bannière et les captures restent cohérentes :

```text
Brand: "Link Titles", a browser extension that turns raw, unreadable URLs in web pages into a small icon
followed by the page title. Visual identity: clean, modern, flat design; one saturated accent color
(teal #0D9488) with a lighter tint (#99F6E4) on white or very dark neutral (#15171A) backgrounds;
rounded shapes; generous whitespace. No Google, Chrome, GitHub or other third-party logos or trademarks.
No photorealism, no 3D clay, no gradients with more than two stops.
```

## 1. Icône (128 × 128)

Règles du Store : PNG 128 × 128, dessin de **96 × 96** centré, **16 px de marge transparente** autour.
L'icône doit rester lisible à 16 × 16 (barre d'outils) : peu d'éléments et des traits épais.

```text
App icon for a browser extension named "Link Titles", 1024x1024, transparent background.
Centered artwork occupying 75% of the canvas (leave a 12.5% transparent margin on every side).
Concept: a raw URL becoming a readable title. A rounded-square tile in teal #0D9488. On it, in white:
a bold chain-link symbol on the left, and to its right one thick horizontal rounded bar (the "title"),
with a thinner, shorter bar below it in #99F6E4. Alternatively: a short bracketed URL fragment "</>" or
"://" morphing into a solid title bar.
Flat vector style, thick strokes, no text, no letters, no fine detail, no shadow inside the tile,
must stay recognizable when scaled down to 16x16 pixels.
```

Variantes à tester (remplacer la partie « Concept ») :

```text
Concept: a speech bubble containing a small chain link followed by a bold title bar, in white on teal.
```

```text
Concept: a white rounded "chip" (pill shape) containing a tiny colored square icon on the left and a bold
bar on the right, sitting on an teal tile, like a smart link chip in a chat app.
```

Ensuite : réduire à 128, 48 et 16 px. Vérifier le 16 px à l'œil avant de valider.

## 2. Bannière promotionnelle (marquee) 1400 × 560

Les IA écrivent mal le texte : générer l'image **sans texte**, puis ajouter le titre et l'accroche
dans un éditeur (Figma, Canva…).

```text
Wide promotional banner, 1400x560, for the browser extension "Link Titles".
Left 45% of the image: empty, calm teal #0D9488 background, reserved for a headline added later
(no text in the image).
Right 55%: a stylized, simplified chat or comment interface floating on the teal background, drawn as a
clean flat UI illustration (white cards, subtle soft shadow). Show two message bubbles:
the first contains a long, unreadable raw URL drawn as grey gibberish characters with slashes;
the second shows the same link transformed into a neat inline chip: a small colored document icon
followed by a short bold title line. A subtle curved arrow or sparkle connects the raw URL to the chip,
suggesting transformation.
Flat vector illustration, crisp edges, lots of whitespace, no real logos, no readable text.
```

Texte à ajouter ensuite (à gauche) :
- Titre : **Link Titles**
- Accroche : *Turn raw URLs into readable titles.* (fr : *Des titres à la place des URLs illisibles.*)

## 3. Captures d'écran 1280 × 800

Le Store veut des captures qui montrent **le vrai fonctionnement** de l'extension. Une capture
inventée par une IA risque d'être jugée trompeuse en review. Il faut donc faire de **vraies captures**,
et utiliser l'IA seulement pour le **fond et le cadre** autour.

### Captures à faire (vraies)

1. **Avant / après dans un chat** : la même conversation (Google Chat ou Slack) avec des liens Docs et
   GitHub bruts, puis transformés en icône + titre.
   Légende : *Raw links become readable titles.*
2. **Google Sheets** : un lien vers une feuille avec `gid` et `range`, affiché avec l'onglet et la plage
   en discret.
   Légende : *Sheets links show the tab and range.*
3. **Popup** : le popup ouvert sur une page, avec le site courant et la liste des domaines trouvés.
   Légende : *Turn sites on or off from the toolbar.*
4. **Menu clic droit** : le sous-menu Link Titles ouvert sur un lien réécrit.
   Légende : *Copy the title or a Markdown link in one click.*
5. **Page d'options** : l'onglet « Sites des liens », avec quelques domaines activés et d'autres non.
   Légende : *You choose which sites are contacted. Nothing else is.*

Conseils :
- Fenêtre du navigateur à 1280 × 800, ou capture recadrée au même format de 16:10.
- Données fictives et propres : noms de documents parlants, aucun nom ou email réel.
- Faire une série en anglais pour la fiche principale. La série en français est optionnelle (fiche localisée).

### Fond et cadre (IA, optionnel)

Pour présenter la capture dans un cadre homogène, avec la légende en haut :

```text
Background for a product screenshot, 1280x800. Soft teal #0D9488 to #14B8A6 diagonal background with a
very subtle abstract pattern of thin rounded lines suggesting chain links, low contrast.
Leave the top 120 pixels calm and empty for a caption added later, and a large empty rounded rectangle
area (about 1120x620, centered below) where a real screenshot will be placed.
Flat, minimal, no text, no UI, no logos.
```

Ensuite, dans l'éditeur : placer la vraie capture dans la zone vide (coins arrondis, ombre légère) et
la légende en blanc dans la bande du haut.

## Autres formats du Store

- **Petite vignette promotionnelle 440 × 280** : je ne suis pas sûr qu'elle soit obligatoire, à
  vérifier dans le dashboard. Reprendre la bannière, recadrée sur l'illustration du chip, avec le titre
  « Link Titles ».
