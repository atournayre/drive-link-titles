# Privacy Policy — Drive Link Titles

Last updated: 2026-12-04

Drive Link Titles replaces bare links in web pages (links whose text is the URL itself) with an icon and
the title of the linked page. Google Docs / Sheets / Slides / Forms / Drive links are handled out of the box;
any other site only after you enable it in the options.

## What the extension processes

- **Links in the page**: the content script reads links (`<a>`) whose text is a URL, in the pages you visit.
  The rest of the page is neither read nor stored.
- **Page title**: for each such link whose domain you enabled (Google domains are enabled by default), the
  extension requests the linked page and keeps only the content of its `<title>` tag. Your cookies for that
  site are sent only if you checked "Cookies" for that domain (checked by default for Google). Cookies and
  credentials are never read by the extension; the browser attaches them.
- **Discovered domains**: the domains of bare links seen in pages, and the domains of the pages where such
  links were seen, are stored with a counter in `chrome.storage.local`, on your device, so you can enable or
  disable them in the options. This list can be cleared at any time ("Forget discovered domains").
- **Turned-off links**: links you turn off from the right-click menu are stored in `chrome.storage.local`,
  on your device, and listed in the options page where you can remove them.
- **Clipboard**: when you choose "Copy title" or "Copy as Markdown" in the right-click menu, that text is
  written to the clipboard. The clipboard is never read.
- **Local cache**: titles found are kept for 6 hours in `chrome.storage.local`, on your device.
- **Settings**: your enabled/disabled domains are saved in `chrome.storage.sync` (synced by Chrome with your
  Google account if sync is enabled).

## What is never done

- No data is sent to the developer or to any third party: the only network requests made by the extension
  go to the linked pages of domains you enabled (by default `docs.google.com` and `drive.google.com`).
- No request to local network addresses, IP addresses or `localhost`.
- No identifiers, usage statistics, advertising or analytics tools.
- No data is sold, shared or used for any purpose other than displaying page titles.
- No remote code is loaded or executed.

## Limited Use

The use of information obtained by the extension complies with the Chrome Web Store "Limited Use"
policy: it is used only to provide the described feature (displaying page titles), is not transferred
to anyone, is not used for advertising and is not read by humans.

## Your control

- Enabled/disabled domains and discovered domains: the extension's options page.
- Data removal: uninstalling the extension deletes the cache and the local settings.

## Contact

aurelien.tournayre@gmail.com
