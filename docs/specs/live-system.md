---
feature: live-system
status: verified 2026-12-27
touches: src/features/live-system, src/components/site/wheel.ts, src/app/globals.css, src/app/page.tsx, e2e/hero.spec.ts
parts: live-system-log.md, home-stream.md
updated: 2026-12-27
---
# Live system (home hero)

The name in particles, and one screen down the simulated system it turns into. Decisions: `docs/design/DECISIONS.md` D26, D28 and D29.

## Rows
| Input | Result |
|---|---|
| Wheel notch, trackpad fling or swipe on the name | Exactly one stop: the system |
| Arrive at the system | It is built from pieces, the database first and the screens last. Then one order goes through every layer, and the traffic starts when that order reaches the rows |
| Click a link to another page while the system is on screen | The pieces lift off (0.45 s), then the page opens |
| Open a tab | Its layer stays, the others lift off |
| Leave a tab open, scroll away, come back | The System tab is open again |
| Ship a version | Each new pod starts beside an old one, which stops when the new one is ready |
| Restore the index | Lists stay slow for 2.4 s while Postgres builds it. A second press stops the build |
| Swipe on the system, down or up | The page below, or the name |
| Pointer over the name / click / press and hold | Whirlpool / blast / galaxy that explodes on release |
| Three quick clicks on the name | It spells "200 OK", then returns |
| Click a pod, an empty slot, a ring, a row | Kill, add, test that check, look the row up |
| Click a part of the web app or the phone | The top bar refreshes the orders, the side menu opens the profile (web app only), the cards and the phone's picture the products, a line of text that order, the button places a new one |
| Click the first line after placing an order | Opens that order |
| The same clicks as a viewer | Everything opens, only the order gets a 403 |
| The same clicks offline | The saved copy, and a line in the log. Only an order goes to the outbox |
| Press "Place an order" several times | The phone and the web app take turns |
| Drop the index, then spike traffic | p95 and failures rise, the autoscaler adds pods |
| Kill the last ready pod | Refused, and the panel says why |
| Go offline, place orders, reconnect | Orders wait beside the screen that made them, then send from there, oldest first |
| Keyboard | Arrows, Home and End move the tabs; Page and Space keys move the stops |
| Reduced motion | No tour, no stream, no building, instant moves; every control still works |
| No WebGL | `StaticHero`: poster and plain text of all layers |
| No JavaScript | Name, intro and the text of all five tabs |

## State
- **Stops:** name (scroll 0), system (one stage height), then the free page. `stage[data-at]` is `name`, `between` or `system`.
- **Tabs:** System, Interface, API, Cluster, Data (`views.ts`). The tour plays them until the visitor presses, picks a tab, or focuses by keyboard.
- **Pod:** scheduled, ready, killed, back by itself. Rollouts replace pods one at a time.
- **Pieces:** `geometry.ts` gives every particle a rigid piece, `pieces.ts` has the clocks that move them. The shift is added after the particle springs, so a piece stays crisp. The panel's parts move with the Web Animations API (`mount` in `engine.ts`).
- **Model:** `model.ts` is a queueing model (M/M/c): traffic that wanders around its mean, the wait for a worker, and the share no worker is free for.
- **Numbers:** every simulated request is timed by `timing` in `traffic.ts` and counted by `meter.ts`. req/s, p95, failures and the load per pod are read from there. One request in 16 (180 in a spike) is also drawn as a dot and logged, so numbers, dots, log and trace cannot disagree.
- **Traffic gate:** `scene.open` is false until the first order (`scene.lead`) reaches the rows. Offline, with a tab open or with reduced motion it opens at once.
- **Screens:** `SCREENS` in `geometry.ts`: 0 the phone, 1 the web app. A request starts and ends at its own screen, also after a retry.
- **Parts of a screen:** `press` in `screens.ts` turns the point into a request, and the tooltip uses the same function. The parts have no gaps, so a finger always hits one.
- **A press:** its request leaves from the pressed part and comes back to it, and the part lights up with the answer. The button and the tour still start at the order button.
- **Traffic:** drawn requests are steps of a visit (`VISITS` in `actions.ts`): open the profile, list, open an order, buy. After a new order the app loads its list again. The 14 requests at once all come from the web app.
- **Outbox:** one queue of at most 24 for both screens. When it is full, background traffic makes room for the visitor's orders.

## Rules
- One raw WebGL1 canvas in a sticky stage. No three.js here; `engine.ts` is the only file that touches the DOM per frame.
- React renders text and controls only. The engine publishes `Ui` when a control changes, never per frame.
- `leave-link.ts` decides which clicks wait for the system. The engine calls `preventDefault` in the capture phase, so Next's link runs its own handler but leaves the switch to `router.push`. After 0.9 s the page opens whatever the system does; if it has not come after 4 s, the system is built again. The back button does not wait.
- `destroy` cancels the panel's animations: Next keeps the hidden home page, and a finished one would leave its text invisible.
- Touch devices snap in CSS: `html[data-stops]` in `globals.css`. The snap targets are spacers, not the stage, so an address bar never moves them.
- `html[data-stops]` must go in the commit that hides the page (`useLayoutEffect` cleanup). Later, a phone snaps the next page to its footer.
- Mouse and trackpad go through `createWheelGate` (`stops.ts`), registered with `interceptWheel`.
- The gate swallows the rest of a gesture after it moved a stop.
- A scroll that rests between stops finishes in its direction (`finishAt`).
- The hero's anchor button stops its click event: Lenis also listens for anchor clicks and would start a second scroll.
- A phone on its side (under 768 px wide, wider than 3:2) gets the wide layout: panel left, system right.
- Camera shots per tab are in `camera.ts`. A test keeps every particle inside the free box at each tested size.
- `HeroLink` (`home-stream/store.ts`) tells the stream where the system sits and how far the page has passed it.

## Limits
- Particles: 19,000 on desktop, 8,600 on phones. Average frames over the budget (`SLOW` in `engine.ts`) draw every second particle.
- Drawing stops while the tab is hidden, a dialog is open, or the page is past the hero.
- Very small phones (under 600 px high) hide the lead text of each tab.

## Risks
- Real iPhone Safari is unverified; Playwright WebKit passes.
- The slow-frame fallback has not been triggered in a test (unverified).
- Posters and the demo video are screenshots: run `scripts/hero-poster.mjs` (also draws the cover of the "This Portfolio" case study) and `scripts/demo-video.mjs` after a visual change.
