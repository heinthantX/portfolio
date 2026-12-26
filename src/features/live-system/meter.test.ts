import { describe, expect, it } from "vitest";
import { createMeter } from "./meter";

describe("meter", () => {
  it("has no numbers before the first answer", () => {
    expect(createMeter().read(3)).toMatchObject({ rps: 0, p95: 0, failed: 0 });
  });

  it("reads rate, p95, failures and pods from what was answered", () => {
    const meter = createMeter();
    for (let i = 0; i < 1000; i++) meter.add(i / 100, i % 10 ? 10 : 400, i % 5 > 0, i % 2);
    const { rps, p95, failed, pods } = meter.read(10);
    expect(rps).toBeCloseTo(100, 0);
    expect(p95).toBeGreaterThan(370);
    expect(p95).toBeLessThan(430);
    expect(failed).toBeCloseTo(20, 0);
    expect(pods.slice(0, 3).map(Math.round)).toEqual([50, 50, 0]);
  });

  it("forgets what is older than its window, and everything on reset", () => {
    const meter = createMeter();
    for (let i = 0; i < 100; i++) meter.add(i / 100, 10, true, 0);
    expect(meter.read(1.3).rps).toBeGreaterThan(50);
    expect(meter.read(9)).toMatchObject({ rps: 0, p95: 0 });
    meter.reset();
    expect(meter.read(1.3)).toMatchObject({ rps: 0, p95: 0 });
  });
});
