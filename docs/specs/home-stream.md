# home-stream

Home page only (D25, D26). A packet stream starts under the live system, flows behind the rest of the home page and narrows to a small gold glow at `#contact`.

## Architecture
- `src/features/home-stream/`: `HomeStream.tsx` (mounted in `layout.tsx` so it can freeze and fade out over 0.6s on route change; renders nothing off `/`), `StreamCanvas.tsx` (one fixed full-viewport canvas, `-z-10`, pointer-events none, aria-hidden), `points.ts` and `packets.ts` (what it draws), `store.ts` (the hero registers a `HeroLink`), `measure.ts` (section + text rects in document coords), `waveDriver.ts` (pure spine/regime/packet logic, unit tested).
- The hero has its own canvas (`live-system.md`). This one loads when the part below the hero is within 90% of a screen, and draws only while that part is seen.
- The stream starts at the system's horizontal centre (`HeroLink.centre`) and fades in over the first 0.35 screens past the hero (`RAMP`). It starts in the colour of the system's rows (`HeroLink.tint`) and turns neutral over 900 px. The hero's canvas and its deep background fade out at their lower edge, so no line shows between the two.
- **Text:** `textMask` (`waveDriver.ts`) is one map of the whole document: 1 on text, 0 from 44 px away. The shader and the packets both read it. 40% of the points stay on text, at half strength. A gap between two columns stays open.
- **Light theme:** dots are ink, and ink piles up to black. So they are `--muted` at 60% (`INK` in `points.ts`).
- Ported from the reverted site-wide build (8d7a1dd, `docs/archive/site-wave.md` has the full regime/packet constants).
- Cursor lens constants live in one place: `LENS = { r: 130, push: 46, glow: 0.85, grow: 0.7 }`, exported from `points.ts`. Its vertex shader applies the lens in screen px to `q` before building `fw`. `usePointer` (`signal-scene/scene.ts`) trails the pointer at `1 - exp(-dt * 16)`.
- `packets.ts` applies the same `LENS` to the gold, flash and ack sprites. The end glow does not get the lens.

## Core flows
- Stream: noise spine (value noise + domain warp + mean-reverting heading, no periodic sway), per-section regimes (river, braid, delta, fibre, pool, funnel; card sections lean pool; contact = funnel), thinning under text, gold packets (drops, resends, rare acks), scroll velocity stirs it.
- Cursor lens (ring push + highlight) on desktop, for points and packets. Within `LENS.r` (130px) a point is pushed outward by `f² · 46px` where `f = 1 - d / 130`. Its alpha gains `f · 0.85` (scaled by `uSiteA`, and only for points already visible). Its size grows by `×(1 + f · 0.7)`. The constants are ported from the owner's reference prototype (`emit` in the `index.html` prototype). It replaces the earlier world-space cursor repel. On the light theme the ring turns amber instead of darker: alpha gains `f · 0.12`, size `×(1 + f · 0.3)`.
- Route change off `/`: last frame freezes and fades (~0.8s), then the route's AmbientBackground shows. Back on `/`: starts at the hero.

## Edge cases
- Pauses while the tab is hidden or the command palette is open.
- Reduced motion or no WebGL: no stream.
- Phones and low-power devices: 6000 points and dpr ≤ 1.25, else 16000 and 1.75.
- Lens is desktop only: a coarse pointer turns `usePointer` off.

## Autonomous UX Polish
- The lens glides to the pointer instead of snapping, so entering and leaving the ring reads as a soft push.
- The lens is gated to `pointer: fine`, so touch devices keep the calm stream with no extra work per frame.
- Reduced motion has no stream, so the lens never runs for users who opted out of motion.

## Header bends (2026-10-24)
`measure.ts` reads each section's heading block (eyebrow + h2, measured to where the text ends). The spine starts curving out above it, passes on the side with room (desktop: right), hugs the edge and tucks back under the corner. Gap, curve length, hug, reach and tuck are noise-seeded per heading; the shift is continuous and keeps channel order (no crossing, no periodic sway). Phones: smaller gap, thinner band (45% squeeze vs 20%). Known: pool-regime swirls aren't deflected; the Contact tuck crosses the "Open to…" line.

## Resume
Tab return / modal close: the scene keeps its own monotonic clock, so it lands in the state for the current scroll (see `docs/memory/fixes.md`).
