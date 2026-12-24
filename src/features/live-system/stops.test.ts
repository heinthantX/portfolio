import { describe, expect, it } from "vitest";
import { createWheelGate, finishAt } from "./stops";

const H = 900;

/** Feeds wheel events 16 ms apart; returns the glides, and where native scrolling got to. */
function wheel(from: number, deltas: number[], gate = createWheelGate(), at = 1000) {
  let y = from;
  const glides: number[] = [];
  for (const [i, dy] of deltas.entries()) {
    const { pass, to } = gate(dy, y, H, at + i * 16);
    if (pass) y = Math.max(0, y + dy);
    if (to !== undefined) {
      glides.push(to);
      y = to;
    }
  }
  return { y, glides };
}
/** A trackpad fling: a push and its long tail. */
const fling = (peak: number) => Array.from({ length: 60 }, (_, i) => peak * 0.93 ** i);

describe("wheel gate", () => {
  it("one mouse notch goes one stop", () => {
    expect(wheel(0, [100])).toEqual({ y: H, glides: [H] });
    expect(wheel(H, [-100])).toEqual({ y: 0, glides: [0] });
  });

  it.each([12, 40, 160])("a fling of %i never skips the system", (peak) => {
    expect(wheel(0, fling(peak))).toEqual({ y: H, glides: [H] });
  });

  it("a nudge is not a gesture", () => {
    expect(wheel(0, [5, 6, 4]).glides).toEqual([]);
  });

  it("from the system the page scrolls on freely", () => {
    expect(wheel(H, [100, 100])).toEqual({ y: H + 200, glides: [] });
  });

  it("a fling up from the page below stops at the system", () => {
    expect(wheel(H + 700, fling(-120)).glides).toEqual([H]);
  });

  it("a second gesture after a pause, or a stronger push in the tail, goes on", () => {
    const gate = createWheelGate();
    wheel(0, [100], gate, 1000);
    expect(wheel(H, [100], gate, 1000 + 300).y).toBe(H + 100);
    const tail = createWheelGate();
    wheel(0, fling(40), tail, 1000);
    expect(wheel(H, [60], tail, 1000 + 60 * 16).y).toBe(H + 60);
  });

  it("turning around is a new gesture", () => {
    const gate = createWheelGate();
    wheel(0, [100], gate, 1000);
    expect(wheel(H, [-100], gate, 1016).glides).toEqual([0]);
  });
});

describe("finishAt", () => {
  it("leaves a page alone that rests on a stop or below the hero", () => {
    for (const y of [0, 5, H - 4, H, H + 300]) expect(finishAt(y, H, 1)).toBeNull();
  });

  it("finishes in the direction of travel, and turns back after a nudge", () => {
    expect(finishAt(200, H, 1)).toBe(H);
    expect(finishAt(40, H, 1)).toBe(0);
    expect(finishAt(700, H, -1)).toBe(0);
    expect(finishAt(870, H, -1)).toBe(H);
  });
});
