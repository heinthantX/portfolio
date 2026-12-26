import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { buildParticles, KIND, LOOSE } from "./geometry";
import { createModel } from "./model";
import { createBuild, POSE } from "./pieces";
import { createScene } from "./scene";

const p = buildParticles(8600, mulberry32(7));
function setup() {
  const v = createScene(createModel(mulberry32(1)), mulberry32(2), {
    small: false,
    reduced: false,
  });
  const b = createBuild(p.pieces);
  const run = (seconds: number, up: boolean, focus = 0) => {
    for (let t = 0; t < seconds; t += 1 / 60) b.step(1 / 60, up, focus);
    b.pose(v);
  };
  /** height over the seat and opacity of every piece of a layer */
  const layer = (l: number) =>
    p.pieces.flatMap((q, i) =>
      q.layer === l ? [{ up: b.poses[i * POSE + 5], alpha: b.poses[i * POSE + 6] }] : [],
    );
  return { v, b, run, layer };
}

describe("build", () => {
  it("every particle but the dust belongs to a piece of its layer", () => {
    for (let i = 0; i < p.n; i++)
      if (p.kind[i] === KIND.dust) expect(p.piece[i]).toBe(LOOSE);
      else expect(p.pieces[p.piece[i]].layer).toBe(p.kind[i]);
  });

  it("starts with nothing to see, and stands from the database up", () => {
    const { b, run, layer } = setup();
    run(0, true);
    for (let l = 0; l < 4; l++) expect(layer(l).every((q) => q.alpha === 0 && q.up > 1)).toBe(true);
    const seated: number[] = [];
    for (let k = 0; k < 60 && seated.length < 4; k++) {
      run(0.05, true);
      for (const [l, j] of b.joined.entries()) if (j >= 1 && !seated.includes(l)) seated.push(l);
    }
    expect(seated).toEqual([3, 2, 1, 0]);
    expect(b.done(0)).toBe(true);
    for (let l = 0; l < 4; l++)
      for (const q of layer(l)) {
        expect(q.alpha).toBe(1);
        expect(q.up).toBeCloseTo(0, 5);
      }
  });

  it("is gone within half a second when the page changes", () => {
    const { b, run } = setup();
    run(4, true);
    run(0.47, false);
    expect(b.gone()).toBe(true);
    run(4, true);
    expect(b.done(0)).toBe(true);
  });

  it("keeps the open layer and puts the others back at once after", () => {
    const { b, run } = setup();
    run(4, true);
    run(1, true, 3);
    expect(b.joined).toEqual([0, 0, 1, 0]);
    expect([b.done(3), b.done(0)]).toEqual([true, false]);
    run(1.3, true);
    expect(b.done(0)).toBe(true);
  });

  it("leaves the rows to the stream when the page scrolls on", () => {
    const { v, b, run } = setup();
    run(4, true);
    v.out = 0.7;
    b.pose(v);
    expect(b.joined).toEqual([0, 0, 0, 1]);
  });
});
