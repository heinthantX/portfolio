# Memory index

| Topic | Rule (≤15 words) | File#anchor |
|---|---|---|
| Motion: no sideways travel | No ping-pong or sway left/right. Page switches slide vertically (D19). Cursor parallax and hover nudges are allowed. | conventions.md#motion-no-sideways-travel |
| Text reveal mechanism | Reveals are opt-in via `data-paras`, driven by JS IntersectionObserver and WAAPI, not CSS `view()` timelines. Arm in head before paint. Above-the-fold waits 450ms. | architecture.md#text-reveal-uses-js-intersectionobserver-not-css-animation-timeline |
| Home reveals replay | On home, a reveal resets once the target scrolls fully past the bottom edge, so it replays on the next scroll down. Sub-routes reveal once. | architecture.md#home-reveals-replay-on-scroll-back |
| Reveal targets: no translate | Reveal targets never use `translate-*` utilities; WAAPI's fill overrides them. Use margins instead. | conventions.md#reveal-targets-never-use-translate-utilities |
| Nav arrow state | The nav arrow and preview card share one `data-hover` state. Never style the arrow from CSS `:hover`/`:focus-visible`. | conventions.md#nav-arrow-state-comes-from-data-hover |
| Edit globals.css in place | `sed -i ''` replaces the inode and the Next dev watcher serves stale CSS. Edit in place. | conventions.md#edit-globalscss-in-place |
| Experience dots offset | `translate-x-1/2` lost to WAAPI's translate fill, so dots sat 5px off the line. Fixed with `-ml-[4.5px]`. | fixes.md#experience-timeline-dots-sat-5px-off-the-line-2026-10-25 |
| Nav card stuck with no arrow | Card followed React state, arrow followed CSS `:hover`; a missed mouseleave desynced them. Fixed with `data-hover` and a pointer-away close. | fixes.md#nav-preview-card-stuck-open-with-no-arrow-2026-10-25 |
| Home row stagger | `data-block="stagger"`: the container stays still and each `[data-part]` reveals on its own viewport entry (tall rows animated off-screen otherwise). Replaces the left slide, which is removed. | architecture.md#stagger-replaces-the-left-slide-for-home-rows |
| One Lenis feel | Every route uses lerp 0.2 and wheelMultiplier 1. No per-route tuning. | architecture.md#one-lenis-feel-on-every-route |
| Text reveal: head arm | Add `html.paras-armed` in the head script before first paint. Arming after hydration hides painted text. | fixes.md#text-reveal-armed-after-hydration-made-painted-text-vanish-2026-10-24 |
| Text reveal: view transition | Load-time reveals played behind the ~0.7s view-transition snapshot. Delay them 450-500ms. | fixes.md#load-time-reveals-played-behind-the-view-transition-snapshot-2026-10-24 |
| Text reveal: StrictMode | Re-observe anything not yet "in" on the second effect run. Otherwise it stays hidden. | fixes.md#strictmode-double-effect-left-reveals-hidden-forever-2026-10-24 |
| Scroll state | Scroll progress lives in rAF/useFrame, never in React state. | conventions.md#scroll-state-stays-out-of-react |
| Typecheck on fresh checkout | Run `pnpm exec next typegen` before `pnpm typecheck`. | conventions.md#typecheck-needs-typegen-on-a-fresh-checkout |
| Scroll-linked text | Use ScrollWords, not per-word JS. Accent matching strips case and punctuation on both sides. Blur only at ≥768px. | conventions.md#scroll-linked-text-uses-scrollwords |
| Hero scrolling | Hero jumps go through `goTo` in the engine; a `#` link that scrolls itself must stop its click event (Lenis listens too). | conventions.md#hero-scrolling-goes-through-the-stops |
| Hero stops | Two stops. Phones snap in CSS (`html[data-stops]`), wheels go through a JS gate. | architecture.md#hero-scroll-two-stops-native-snap-on-touch |
| Hero engine | Raw WebGL and a queueing model, not a scripted three.js timeline. | architecture.md#hero-is-raw-webgl-and-a-model-not-r3f-and-a-timeline |
| Skill tags | Show skill breadth in copy. Never highlight individual tags. Write MySQL, not MariaDB. | conventions.md#show-skill-breadth-in-copy-not-in-highlights |
| E2E on prod server | Kill the port before rebuilding while `next start` runs. Rebuild before e2e after UI changes (`reuseExistingServer`). Otherwise stale chunks or markup load. | conventions.md#e2e-against-the-prod-server-kill-the-port-first |
| Mobile menu | Below `md` a hamburger opens a full-screen dot menu. `html[data-menu]` turns the page slide off while it is open. Closed menu is `inert`. | conventions.md#mobile-menu-is-a-full-screen-dot-wave |
| Nav current page underline | Current page rests as an underline window of the single nav string, not an arrow. | conventions.md#nav-current-page-rests-as-an-underline |
| Nav hover outlines | Hover outlines come from the single nav string, never per-link boxes. | conventions.md#nav-hover-outlines-come-from-the-nav-string |
| Nav string timing | Nav string and card timing come from `--string-ms`/`--string-ease` on `.main-nav`; never hard-code. | conventions.md#nav-string-timing-shares-css-custom-properties |
| String retreat delay | Retreat waits RETREAT_MS=400 (dive delay plus pull-back) so the line never leaves a box. | conventions.md#string-retreat-delay-retreat_ms |
| getComputedStyle units | getComputedStyle may return `450ms` as `.45s`; parse the unit. | fixes.md#getcomputedstyle-returns-450ms-as-45s-2026-11-07 |
| Nav hover arrow z-index | Put `z-index` on the arrow svgs inside `.nav-shot` (isolation: isolate), never on the `.shot-arrow` wrapper. A wrapper z-index traps the front layer behind the label. | conventions.md#nav-arrow-z-index-goes-on-the-svgs-not-the-wrapper |
| Command menu placeholder | Keep "Type a command or search..." unchanged. The e2e tests rely on it. | conventions.md#command-menu-placeholder-is-a-test-contract |
| Wheel interception | Lenis `virtualScroll` returning false skips Lenis but not native scroll. The interceptor must call `event.preventDefault()`. | fixes.md#lenis-virtualscroll-returning-false-does-not-stop-native-scroll |
| Snap completion | Lenis drops a `scrollTo` `onComplete` when the scroll is interrupted. Use a timestamp or rest timer instead. | fixes.md#lenis-drops-scrollto-oncomplete-when-interrupted |
| Wheel: trackpad push | A swipe's own ramp-up reads as a new push if you only compare with the previous delta. | fixes.md#trackpad-push-misread-from-the-previous-delta |
| Snap easing | Snap steps use ease-out. easeInOut barely moves in its first 200ms and reads as lag on a swipe. | fixes.md#snap-easeinout-reads-as-lag-on-a-swipe |
| R3F Clock patch | `@react-three/fiber` 9.8.x constructs a deprecated `THREE.Clock`. Keep the pnpm patch; re-check or drop it on upgrade. | fixes.md#r3f-98x-constructs-a-deprecated-threeclock |
| Tab in Radix Dialog | Tab handlers need `stopPropagation` as well as `preventDefault`, or FocusScope wraps focus off the input. | fixes.md#tab-inside-a-radix-dialog-moves-focus-off-the-input |
| shadcn data-* variants | `data-selected:` (and similar shadcn variants) match only `="true"`; set the attribute to "true", not "". | fixes.md#shadcn-data-selected-needs-true-2026-10-24 |
| Nav preview card on tab return | Mouse clicks blur the nav link, and window blur closes the card. Focus returning to a clicked link otherwise reopens it with no `mouseleave`. | fixes.md#nav-preview-card-stuck-open-after-returning-to-the-tab-2026-10-25 |
| Touch scroll and pointercancel | A touch scroll ends in `pointercancel`, not `pointerup`. | fixes.md#a-touch-scroll-ends-in-pointercancel-2026-10-24 |
| Next page at its footer | Remove scroll snap in the layout-effect cleanup, or phones snap the next page to its footer. | fixes.md#next-page-opened-at-its-footer-on-phones-2026-12-24 |
| CSS module classes empty | The Turbopack `*.css` rule must skip `*.module.css`. | fixes.md#css-module-classes-were-empty-2026-12-24 |
| Stale CSS on Vercel | Keep Turbopack's build cache off; Vercel restored an old `globals.css`. Live differs from local: compare the deployed CSS. | fixes.md#live-site-served-an-old-globalscss-2026-12-28 |
