import { mulberry32 } from "@/lib/random";

/** Pure, deterministic point clouds. Same input, same points. */

/**
 * Text glyph from 2D samples (x in [-0.5, 0.5], y in height units for width 1), see glyph.ts.
 * Falls back to a plain bar if there are no samples (SSR, tests).
 */
export function glyph(samples: Float32Array, n: number, seed = 1, width = 4.2): Float32Array {
  const out = new Float32Array(n * 3);
  const r = mulberry32(seed);
  const m = samples.length / 2;
  for (let i = 0; i < n; i++) {
    let x: number;
    let y: number;
    if (m > 0) {
      const k = Math.floor(r() * m);
      x = samples[k * 2] + (r() - 0.5) * 0.002;
      y = samples[k * 2 + 1] + (r() - 0.5) * 0.002;
    } else {
      x = r() - 0.5;
      y = (r() - 0.5) * 0.1;
    }
    out[i * 3] = x * width;
    out[i * 3 + 1] = y * width;
    out[i * 3 + 2] = (r() - 0.5) * 0.16;
  }
  return out;
}

/**
 * A sparse "neural" graph over any shape: spread-out points (neurons), each wired to its nearest
 * neighbours. A node's depth is its hop count from its cluster's first neuron, packed into
 * 0..`span`, so a pulse fired there cascades through the cluster and then rests until the next
 * one. `pairs` holds point indices (two per link); `node` holds, per point, [a neuron 0|1, depth,
 * pulse phase]; `phase` is per link.
 */
export function neuralNet(shape: Float32Array, neurons = 110, links = 2, seed = 5, span = 0.4) {
  const n = shape.length / 3;
  const r = mulberry32(seed);
  const d2 = (i: number, j: number) =>
    (shape[i * 3] - shape[j * 3]) ** 2 +
    (shape[i * 3 + 1] - shape[j * 3 + 1]) ** 2 +
    (shape[i * 3 + 2] - shape[j * 3 + 2]) ** 2;
  const pick: number[] = [];
  for (let t = 0; pick.length < neurons && t < neurons * 8; t++) {
    const i = Math.floor(r() * n);
    if (pick.every((j) => d2(i, j) > 0.03)) pick.push(i);
  }
  const adj = pick.map(() => new Set<number>());
  pick.forEach((i, a) => {
    pick
      .map((j, b) => [b, d2(i, j)] as const)
      .filter(([b, d]) => b !== a && d < 0.8)
      .sort((x, y) => x[1] - y[1])
      .slice(0, links)
      .forEach(([b]) => {
        adj[a].add(b);
        adj[b].add(a);
      });
  });
  const pairs: number[] = [];
  const phase: number[] = [];
  const node = new Float32Array(n * 3);
  const hops = new Int32Array(pick.length).fill(-1);
  for (let s0 = 0; s0 < pick.length; s0++) {
    if (hops[s0] >= 0 || adj[s0].size === 0) continue;
    const ph = r();
    const cluster = [s0];
    hops[s0] = 0;
    for (let q = 0; q < cluster.length; q++) {
      for (const b of adj[cluster[q]]) {
        if (hops[b] >= 0) continue;
        hops[b] = hops[cluster[q]] + 1;
        cluster.push(b);
      }
    }
    const far = Math.max(1, ...cluster.map((a) => hops[a]));
    for (const a of cluster) {
      node.set([1, (hops[a] / far) * span, ph], pick[a] * 3);
      // each link once, from the nearer end, so current runs outward
      for (const b of adj[a]) {
        if (hops[b] > hops[a] || (hops[b] === hops[a] && b > a)) {
          pairs.push(pick[a], pick[b]);
          phase.push(ph);
        }
      }
    }
  }
  return { pairs: Uint32Array.from(pairs), phase: Float32Array.from(phase), node };
}
