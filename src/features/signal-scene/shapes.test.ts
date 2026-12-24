import { describe, expect, it } from "vitest";
import { glyph, neuralNet } from "./shapes";

const N = 2000;
const samples = new Float32Array([-0.5, 0.05, 0, 0, 0.5, -0.05]);

describe("glyph", () => {
  it("fills the text's box with finite points, the same ones every time", () => {
    const a = glyph(samples, N);
    expect(a).toHaveLength(N * 3);
    expect(a.every(Number.isFinite)).toBe(true);
    expect(glyph(samples, N)).toEqual(a);
    for (let i = 0; i < N; i++) {
      expect(Math.abs(a[i * 3])).toBeLessThanOrEqual(2.3);
      expect(Math.abs(a[i * 3 + 1])).toBeLessThanOrEqual(1.6);
    }
  });

  it("falls back to a bar when there is nothing to sample", () => {
    expect(glyph(new Float32Array(0), 10).every(Number.isFinite)).toBe(true);
  });
});

describe("neuralNet", () => {
  it("is deterministic, links valid neurons and keeps the cascade within its span", () => {
    const shape = Float32Array.from({ length: N * 3 }, (_, i) => Math.sin(i * 12.9898) * 1.5);
    const a = neuralNet(shape);
    expect(neuralNet(shape)).toEqual(a);
    expect(a.pairs.length).toBeGreaterThan(80);
    expect(a.phase).toHaveLength(a.pairs.length / 2);
    for (let k = 0; k < a.pairs.length; k += 2) {
      const [i, j] = [a.pairs[k], a.pairs[k + 1]];
      expect(i).toBeLessThan(N);
      expect(a.node[i * 3]).toBe(1);
      // current runs outward: never toward a shallower neuron
      expect(a.node[j * 3 + 1]).toBeGreaterThanOrEqual(a.node[i * 3 + 1]);
      expect(a.node[j * 3 + 1]).toBeLessThanOrEqual(0.4 + 1e-6);
    }
  });
});
