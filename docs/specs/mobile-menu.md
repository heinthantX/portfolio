---
feature: mobile-menu
status: verified 2026-12-24
touches: src/components/site/mobile-menu.tsx, src/components/site/dot-wave.ts, src/components/site/page-transition.tsx, src/app/globals.css, e2e/menu.spec.ts
parts: none
updated: 2026-12-24
---
# Site header and phone menu

Below `md` a hamburger at the far right of the header opens a full-screen menu made of dots. Decision: `docs/design/DECISIONS.md` D28. The desktop nav is in `nav-hover-preview.md`.

## Rows
| Input | Result |
|---|---|
| Tap the hamburger | Dots grow out of it until they cover the page, then the page names rise one by one |
| Finger on the menu | Dots near it light up and move away, and the name under it turns amber |
| Tap a page name | The menu stays until the new page is there, then the dots shrink into that name |
| Tap the current page's name | The menu closes |
| Tap Search | The menu closes and the command menu opens |
| `Esc` or the button | The menu closes into the hamburger; `Esc` puts the focus back on it |
| Window grows to `md` while open | The menu closes and the page is free again |
| Reduced motion | A short fade, no dots |

## Rules
- The menu lives inside the header, under the header's own controls, so the logo and the button stay on top.
- `dot-wave.ts` draws on one 2D canvas and knows nothing about the page. `mobile-menu.tsx` owns the DOM.
- While open: the page does not scroll, `#main` and the footer are `inert`, and `html[data-menu]` is set.
- `html[data-menu]` turns the page slide (D19) off. Its snapshot would paint over the menu's dots.
- A long status text wraps beside the Search button (`.dm-foot > span`), so the foot never grows into the last page name at 320×480, whatever font the phone has.
- The closed menu is `inert`. Off home, the House icon in the header stays, and Home leads the list.
- Page numbers in the menu and in the page headers are the same: Work 01, Notes 02, Résumé 03, Uses 04, Contact 05.

## Limits
- Opening slower than 24 ms a frame: the next time there are fewer dots, then only the fade. Closing is not measured, it shares its time with the new page.
- Every row is at least 40 px high at 320×480. A short, wide phone gets two columns.

## Risks
- Not tried on a real phone (unverified).
