# Ambient scene (sub-page backgrounds)

Rationale: `docs/design/DECISIONS.md` (D6 for the ambient canvas, D8 for vertical-only motion, D10 for firing networks, D27 for the building site). Hero scene: `docs/specs/live-system.md`.

## Architecture
- Source: `src/features/ambient-scene/`.
- `AmbientCanvas.tsx`: one cheap R3F canvas behind sub-pages, one variant per route. No bloom, low contrast.
- `firing.ts`:
  - `createFiring`: a seeded spiking net. Each neuron has a spontaneous rate, a carry chance (a spike passes to neighbours), a refractory period, and a pulse travel time along each link.
  - `nearestLinks`: builds each neuron's links to its nearest neighbours.
- `Synapses.tsx`: CPU-rendered overlay used by every variant except build. Links are split into 6 pieces that jag around the pulse head. Nodes flash in the accent colour when they fire.
- `build-plan.ts`: the building site as pure functions. The app screens as dots, the crane as lines, and where each dot is at a given second. `Builds.tsx` draws it with one points object and one line object.
- Variants:
  - **build** (`/work`): app screens made of dots, built by tower cranes. Four sites on desktop, two on low-power devices. One site stands in the empty right half of the page header, the others at the margins.
  - **sheets** (`/uses`): floating drawing sheets. Sheet corners are linked across sheets.
  - **field** (`/notes`): dot neurons. 30 by default, 14 on low-power devices.
  - **graph** (`/resume`): replaces the old static service graph. The cursor raises the firing rate by up to +1.6/s.
  - **packets** (`/contact`): routes turned upright, so packets rise instead of moving sideways. A corner network sits beside them.
- The CSS dot-grid stays behind the canvas, as in D6.

## Core Flows
1. **Load:** the route picks the variant. The canvas loads lazily, after idle.
2. **Firing:** each neuron spikes spontaneously. A spike carries to its neighbours with the carry chance, then the neuron rests for its refractory period. A pulse takes its travel time to cross a link, and the overlay draws it.
3. **Cursor (graph only):** pointer proximity raises the firing rate by up to +1.6/s. It does not change scroll.
4. **Building site:** the frame rises from the ground behind a level line, the crane lowers one part after the other, the finished app runs for 10 s (bars move, a line of light climbs), then its dots lift off and the next app starts. Hover lights the dots near the cursor and builds up to 2.8 times faster. A click on an empty spot of the page knocks the app under it down, and it is built again.
5. **Visibility:** the canvas pauses when the tab is hidden and while the phone menu covers the page (`html[data-menu]`).

## Edge Cases
- Reduced motion does not step the firing simulation or the building site. The page shows a static frame, and clicks do nothing to it.
- Motion is vertical only. Sheets drift vertically, packets rise, and cranes only lower and lift (D8).
- Building site and text: from 1280 px the mask in `globals.css` (`data-variant="build"`) opens on the right, and that site fades to 30% in the first 450 px of scroll, before text moves over it. Narrower screens use the common mask.
- A site that scrolls out at the top comes back from below, so long case studies keep a background.
- All apps of one site must have the same size, because the crane stays while the apps change (tested).
- Low-power devices run the field with 14 neurons instead of 30.
- Without WebGL, the CSS dot-grid remains. Whether the CPU overlay (`Synapses.tsx`) still draws in that case is **open**: it is CPU-rendered, but the fallback path has not been confirmed in code.

## Autonomous UX Polish
- The cursor excites graph neurons, so the graph responds to the reader.
- Networks start mid-activity rather than dead, so the background reads as alive on arrival.
- Sheet corners link across sheets, so the page reads as one system.
