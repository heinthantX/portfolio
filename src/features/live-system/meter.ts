import { clamp } from "./math";
import { MAX_PODS } from "./model";

/** Seconds the latency and error numbers look back, and the shorter look of the request rate. */
const WINDOW = 5;
const RATE_WINDOW = 2;
/** Seconds one slot counts. */
const SLOT = 0.25;
const SLOTS = WINDOW / SLOT;
/** Latency buckets: this many for every doubling, from 1 ms up to 4 s. */
const FINE = 12;
const BUCKETS = FINE * 12;

export interface Reading {
  rps: number;
  p95: number;
  /** percent that did not get a 2xx */
  failed: number;
  /** requests a second, per pod slot */
  pods: number[];
}

/**
 * Counts answered requests the way a metrics server does: every number on screen is read from
 * here, so none can say something the log does not.
 */
export function createMeter() {
  const slots = Array.from({ length: SLOTS }, () => ({
    n: Number.NEGATIVE_INFINITY,
    count: 0,
    failed: 0,
    ms: new Uint32Array(BUCKETS),
    pods: new Uint32Array(MAX_PODS),
  }));
  let first = Number.NaN;
  const sum = new Uint32Array(BUCKETS);

  return {
    /** One request was answered at `now`, by the pod in slot `pod` or by the gateway (-1). */
    add(now: number, ms: number, ok: boolean, pod: number) {
      const n = Math.floor(now / SLOT);
      if (Number.isNaN(first)) first = n;
      const s = slots[((n % SLOTS) + SLOTS) % SLOTS];
      if (s.n !== n) {
        s.n = n;
        s.count = 0;
        s.failed = 0;
        s.ms.fill(0);
        s.pods.fill(0);
      }
      s.count++;
      if (!ok) s.failed++;
      if (pod >= 0) s.pods[pod]++;
      s.ms[Math.min(BUCKETS - 1, Math.max(0, Math.floor(Math.log2(Math.max(1, ms)) * FINE)))]++;
    },
    /** Forgets everything. */
    reset() {
      for (const s of slots) s.n = Number.NEGATIVE_INFINITY;
      first = Number.NaN;
    },
    read(now: number): Reading {
      // the slot still filling up would pull the rate down
      const last = Math.floor(now / SLOT) - 1;
      const pods = new Array<number>(MAX_PODS).fill(0);
      let count = 0;
      let failed = 0;
      let recent = 0;
      sum.fill(0);
      for (const s of slots) {
        if (s.n > last || s.n <= last - SLOTS + 1) continue;
        count += s.count;
        failed += s.failed;
        for (let i = 0; i < BUCKETS; i++) sum[i] += s.ms[i];
        if (s.n <= last - RATE_WINDOW / SLOT) continue;
        recent += s.count;
        for (let i = 0; i < MAX_PODS; i++) pods[i] += s.pods[i];
      }
      // it may have started counting only a moment ago
      const since = Number.isNaN(first) ? 0 : (last - first + 1) * SLOT;
      const seconds = clamp(since, SLOT, RATE_WINDOW);
      let rank = count * 0.95;
      let p95 = 0;
      for (let i = 0; i < BUCKETS && count; i++) {
        if (sum[i] >= rank) {
          p95 = 2 ** ((i + rank / sum[i]) / FINE);
          break;
        }
        rank -= sum[i];
      }
      return {
        rps: recent / seconds,
        p95,
        failed: count ? (failed / count) * 100 : 0,
        pods: pods.map((k) => k / seconds),
      };
    },
  };
}
