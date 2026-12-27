# Fixes

## Lenis virtualScroll returning false does not stop native scroll
Root cause: returning `false` from Lenis's `virtualScroll` callback skips Lenis's own handling, but it does not call `preventDefault` on the native wheel event. The browser still scrolls the page natively, so the wheel interceptor appeared to do nothing.
Fix: the interceptor calls `event.preventDefault()` itself, then returns `false` to swallow the event. In this repo that happens in `src/components/site/wheel.ts` (`interceptWheel` and `routeWheel`). See `docs/specs/live-system.md`.

## Lenis drops scrollTo onComplete when interrupted
Root cause: Lenis does not call a `scrollTo` `onComplete` when the scroll is interrupted by touch or by a new `scrollTo`. Code that waits on `onComplete` never releases its lock.
Fix: use a timestamp or the scroll rest timer (`src/features/live-system/engine.ts`), not `onComplete`.

## Snap easeInOut reads as lag on a swipe
Root cause: an easeInOut step barely moves in its first 200ms, so a swipe's page reaction looked delayed.
Fix: snaps use ease-out curves, which move from the first frame.

## Trackpad push misread from the previous delta
Root cause: comparing each delta with the previous one reads a swipe's own ramp-up as a new push.
Fix: a new push must come some time after the last one and clearly beat the last delta (`createWheelGate` in `src/features/live-system/stops.ts`).

## R3F 9.8.x constructs a deprecated THREE.Clock
Root cause: `@react-three/fiber` 9.8.1 and 9.8.2 construct `THREE.Clock`, which three r186 deprecates and warns about.
Fix: pnpm patch `patches/@react-three__fiber@9.8.1.patch` (listed under `patchedDependencies` in `pnpm-workspace.yaml`) swaps in a Clock-compatible object. Re-check or drop the patch when upgrading `@react-three/fiber`. See `docs/design/DECISIONS.md` D11.

## Tab inside a Radix Dialog moves focus off the input
Root cause: `preventDefault` on Tab stops the browser's focus move, but the keydown still bubbles. FocusScope's keydown handler on an ancestor then wraps focus away from the input when the input is the first or last tabbable element.
Fix: the command menu's Tab handler calls `stopPropagation` as well as `preventDefault`, so FocusScope never sees the key. See `docs/specs/command-menu.md` (Core Flows 3) and `docs/design/DECISIONS.md` D12.

## shadcn `data-selected:` needs "true" (2026-10-24)
shadcn's tailwind.css defines `@custom-variant data-selected { &:where([data-selected="true"]) }`. Command-output rows set `data-selected=""`, so the selection moved but was never drawn. The e2e test checked only the attribute and passed. Set `"true"`, and assert a visible style in tests.

## Text reveal armed after hydration made painted text vanish (2026-10-24)
Root cause: the reveal class was added after hydration, so text that had already painted was hidden and then shown again. The result read as a flicker with no animation.
Fix: `ARM_SCRIPT` in the `<head>` of `src/app/layout.tsx` adds `html.paras-armed` before first paint. See `docs/memory/architecture.md` and `docs/specs/text-reveal.md`.

## Load-time reveals played behind the view-transition snapshot (2026-10-24)
Root cause: the page-switch view transition snapshot covers the page for about 0.7s, so load-time animations ran hidden behind it and were never seen.
Fix: above-the-fold reveals wait 450-500ms before starting. See `docs/memory/architecture.md` and `docs/specs/text-reveal.md`.

## StrictMode double effect left reveals hidden forever (2026-10-24)
Root cause: under React StrictMode the first effect run marked elements pending. Its cleanup disconnected the IntersectionObserver, and the second run skipped those elements because they were already marked. They stayed hidden.
Fix: the second run re-observes anything not yet in the "in" state. See `docs/specs/text-reveal.md` (Edge Cases).

## Nav preview card stuck open after returning to the tab (2026-10-25)
Root cause: a mouse-clicked nav `Link` stays focused across client navigation because the header persists. On tab return the browser refocuses it, firing `onFocus` → `show()`. No `mouseleave` fires, so the card stays.
Fix: on a desktop mouse click (`e.detail > 0`) the link blurs; `MainNav` closes the card on window `blur`. See `docs/specs/nav-hover-preview.md`.

## R3F frameloop switch resets the clock (2026-10-24)
react-three-fiber 9.8.1 resets `clock` to 0 whenever `frameloop` changes, for example when a tab is hidden or a modal opens. Elapsed time then runs backwards on resume and easing gets a negative dt. Fix: `SignalPoints` and `StreamCanvas` keep their own monotonic clock. Never trust R3F's clock across frameloop changes.

## Experience timeline dots sat 5px off the line (2026-10-25)
Root cause: Tailwind v4 `-translate-x-1/2` writes the CSS `translate` property. The WAAPI RISE reveal animates `translate` with fill both, so the animation's fill overwrote the utility and the dots sat 5px right of the line.
Fix: `-ml-[4.5px]` (a margin) instead of the translate utility. Rule in `docs/memory/conventions.md`: reveal targets never position themselves with `translate-*`. See `docs/specs/text-reveal.md`.

## Nav preview card stuck open with no arrow (2026-10-25)
Root cause: the card followed React hover state, but the arrow followed CSS `:hover`. A missed `mouseleave` left the two out of sync: the card stayed open while the arrow had retracted.
Fix: one source of truth. The link gets `data-hover` from React state and every arrow selector reads it. A window `pointermove` closes the card once the pointer is outside the nav, unless a link has `:focus-visible`. See `docs/specs/nav-hover-preview.md`.

- **Hydration mismatch from reveal markers (2026-10-24):** text-reveal.tsx set `data-para` on nodes the MutationObserver saw before React hydrated them, so React reported an attribute mismatch (Eyebrow on /contact). Fix: no DOM writes; reveal with `el.animate()` and track state in a WeakSet.

- **Reveals did not replay on back/forth navigation (2026-10-24):** Next keeps visited routes mounted but hidden (2 `[data-paras]` regions in the DOM), so returning showed already-revealed nodes. Fix: on each pathname change, next frame, cancel and re-observe reveals of blocks that are `checkVisibility()`.

## A touch scroll ends in pointercancel (2026-10-24)
Root cause: when the browser takes over a touch scroll it fires `pointercancel` instead of `pointerup`, so a "pressed" flag stays true.
Fix: treat `pointercancel` as `pointerup`. The hero no longer needs it for scrolling: phones snap in CSS (`docs/specs/live-system.md`).

## Next page opened at its footer on phones (2026-12-24)
Root cause: `html[data-stops]` turns on scroll snap with the footer as a snap point. It was removed in `useEffect` cleanup, after the next page was already laid out, so the browser snapped that page to its footer. A hero scroll still running also moved the next page.
Fix: remove it in the `useLayoutEffect` cleanup and stop the scroll there (`src/features/live-system/LiveSystem.tsx`). Tests: "the next page opens at its top" in `e2e/hero.spec.ts`.

## Hero button jumped instead of gliding on phones (2026-12-24)
Root cause: Lenis with `anchors: true` listens for `#` link clicks on `window`, so the button's own scroll and Lenis's scroll ran together.
Fix: `event.stopPropagation()` in the button's click handler.

## CSS module classes were empty (2026-12-24)
Root cause: the Turbopack `*.css` rule for Tailwind also matched `*.module.css` and turned modules into plain CSS, so `css.name` was undefined.
Fix: a `condition` in `next.config.ts` skips `*.module.css`.

## getComputedStyle returns 450ms as .45s (2026-11-07)
Root cause: `getComputedStyle` can return a custom property `450ms` as `.45s`. Reading only the number misreads the duration.
Fix: `timing()` in `src/components/site/nav-string.ts` parses the unit before using the value. See `docs/memory/conventions.md` (Nav string timing shares CSS custom properties).

## Live site served an old globals.css (2026-12-28)
Root cause: Vercel restores `.next/cache`, and Turbopack's build cache kept the `globals.css` from before the phone menu (2026-12-24). New markup shipped without its styles: the unstyled menu canvas grew without end through its ResizeObserver, Chrome on phones painted only half the page, and the menu button had no size. CI builds without that cache, so every test passed.
Fix: `experimental.turbopackFileSystemCacheForBuild: false` in `next.config.ts`. When live and local differ, compare the deployed CSS with a local build first.
