import { describe, expect, it } from "vitest";
import { nextLevel, radius } from "./dot-wave";

describe("dot sheet", () => {
  it("is nothing when closed and leaves no hole when open", () => {
    for (const gap of [15, 22])
      for (let far = 0; far <= 1; far += 0.05) {
        expect(radius(0, far, gap)).toBe(0);
        // two dots across a cell's diagonal have to meet
        expect(radius(1, far, gap)).toBeGreaterThan((gap * Math.SQRT2) / 2);
      }
  });

  it("grows from the button outwards, and never shrinks while opening", () => {
    expect(radius(0.3, 0, 15)).toBeGreaterThan(radius(0.3, 0.4, 15));
    for (let p = 0; p < 1; p += 0.05)
      expect(radius(p + 0.05, 0.5, 15)).toBeGreaterThanOrEqual(radius(p, 0.5, 15));
  });

  it("draws less after a slow run: fewer dots, then a plain fade", () => {
    expect(nextLevel(0, 16.7)).toBe(0);
    expect(nextLevel(0, 40)).toBe(1);
    expect(nextLevel(1, 40)).toBe(2);
    expect(nextLevel(2, 40)).toBe(2);
  });
});
