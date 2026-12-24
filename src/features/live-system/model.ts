import { clamp, ease, mix } from "./math";

/**
 * The simulated system behind the home page: a small queueing model, so the numbers on screen
 * follow from what the visitor does instead of being scripted. Pure: time comes in through
 * `step`, randomness through `rnd`. Nothing visual lives here.
 */

/** Requests one pod works on at a time. */
export const CONC = 8;
export const ROWS = 1_000_000;
export const MAX_PODS = 12;
export const MIN_PODS = 3;
export const CALM_RPS = 40;
export const SPIKE_RPS = 2400;
/** Requests the screens keep while offline. */
export const OUTBOX_MAX = 24;
/** The autoscaler's target: share of busy workers. */
const TARGET_UTIL = 0.7;
const APP_MS = 11;

export type Role = "viewer" | "editor" | "admin";
export type OrderState =
  | "sending"
  | "saved on device"
  | "confirmed"
  | "429 refused"
  | "403 refused"
  | "422 refused";

export interface Pod {
  id: string;
  /** scheduled (it may still be starting or restarting) */
  on: boolean;
  /** takes traffic from this time on */
  readyAt: number;
  /** killed, and back at this time; 0 when not killed */
  deadUntil: number;
  ver: number;
}
export interface Order {
  n: number;
  state: OrderState;
  ms?: number;
}

/** A request kept until the network is back, by the screen that sends it. */
export interface Kept {
  screen: number;
  /** the visitor's own order, or null for background traffic */
  order: Order | null;
}

/** Milliseconds the orders query takes: an index lookup, or a scan of every row. */
export const queryMs = (indexed: boolean) => (indexed ? 3 : 412);

/**
 * Load on `pods` pods at `rps` requests a second: share of busy workers, p95 latency and the
 * share of requests that fail. Waiting time is Sakasegawa's approximation for an M/M/c queue.
 */
export function load(rps: number, pods: number, indexed: boolean) {
  const service = APP_MS + queryMs(indexed);
  const c = Math.max(1, pods) * CONC;
  const util = (rps * service) / 1000 / c;
  const q = Math.min(util, 0.985);
  const wait = (service * q ** (Math.sqrt(2 * (c + 1)) - 1)) / (c * (1 - q));
  const p95 = 36 + service * 1.5 + 3 * wait;
  return {
    util,
    p95: util > 1 ? Math.min(3000, p95 * (1 + (util - 1) * 2)) : p95,
    failed: util > 1 ? (1 - 1 / util) * 100 : 0,
  };
}

export type Model = ReturnType<typeof createModel>;

export function createModel(rnd: () => number, onRolled: (pod: number) => void = () => {}) {
  const newId = () => `api-${(4096 + Math.floor(rnd() * 60000)).toString(16).slice(0, 4)}`;
  const pods: Pod[] = Array.from({ length: MAX_PODS }, (_, i) => ({
    id: newId(),
    on: i < MIN_PODS,
    readyAt: 0,
    deadUntil: 0,
    ver: 2,
  }));
  const orders: Order[] = [
    { n: 1040, state: "confirmed", ms: 61 },
    { n: 1041, state: "confirmed", ms: 57 },
  ];
  let scaleAt = 0;
  let shrinkAt = 0;
  let rollout: { at: number; pod: number }[] = [];

  const m = {
    now: 0,
    pods,
    orders,
    /** newest last */
    logs: ["cluster ready, 3 pods"],
    rps: CALM_RPS,
    offline: false,
    role: "editor" as Role,
    indexed: true,
    ver: 2,
    /** oldest first */
    outbox: [] as Kept[],
    p95: 60,
    failed: 0,
    util: 0,
    /** the schema ring shows its refusal, and the rate limit its overflow, until these times */
    badUntil: 0,
    limitedUntil: 0,

    log(line: string) {
      m.logs.push(line);
      if (m.logs.length > 5) m.logs.shift();
    },
    up: (i: number) => pods[i].on && !pods[i].deadUntil && m.now >= pods[i].readyAt,
    /** Indices of the pods that take traffic. */
    live: () => pods.flatMap((_, i) => (m.up(i) ? [i] : [])),
    scheduled: () => pods.reduce((n, p) => n + (p.on ? 1 : 0), 0),
    /** A random pod that takes traffic, or -1. */
    pick() {
      const live = m.live();
      return live.length ? live[Math.floor(rnd() * live.length)] : -1;
    },
    spiking: () => m.rps > 100,

    /** Advances time. `running` is false while the system is not on screen: no load, no scaling. */
    step(dt: number, running = true) {
      m.now += dt;
      for (const p of pods) {
        if (!p.deadUntil || m.now < p.deadUntil) continue;
        p.deadUntil = 0;
        p.readyAt = m.now;
        m.log(`pod/${p.id}  running`);
      }
      while (rollout.length && m.now >= rollout[0].at) {
        const { pod } = rollout[0];
        rollout.shift();
        if (!pods[pod].on) continue;
        pods[pod].ver = m.ver;
        m.log(`pod/${pods[pod].id}  v1.4.${m.ver} ready`);
        onRolled(pod);
      }
      if (!running) return;
      const viewer = m.role === "viewer";
      const now = load(m.offline || viewer ? 0 : m.rps, m.live().length, m.indexed);
      m.util = now.util;
      m.p95 = mix(m.p95, now.p95, ease(dt, 3.7));
      m.failed = m.offline ? 0 : mix(m.failed, viewer ? 100 : now.failed, ease(dt, 5));
      if (m.failed < 0.05) m.failed = 0;
      autoscale();
    },

    order(state: OrderState): Order {
      const o = { n: orders[orders.length - 1].n + 1, state };
      orders.push(o);
      if (orders.length > 5) orders.shift();
      return o;
    },
    /** The oldest request leaves the outbox. */
    drain(): Kept | null {
      if (m.offline) return null;
      const kept = m.outbox.shift() ?? null;
      if (kept?.order) kept.order.state = "sending";
      return kept;
    },
    save(own: boolean, screen: number) {
      const order = own ? m.order("saved on device") : null;
      if (m.outbox.length >= OUTBOX_MAX) {
        if (!order) return;
        // full: background traffic makes room for the visitor's order
        const spare = m.outbox.findIndex((q) => !q.order);
        m.outbox.splice(Math.max(0, spare), 1);
      }
      m.outbox.push({ screen, order });
    },

    /** Kills a pod that takes traffic; null when it is not up or is the last one standing. */
    kill(i: number): string | null {
      const p = pods[i];
      if (!p || !m.up(i) || m.live().length < 2) return null;
      const old = p.id;
      p.deadUntil = m.now + 2.4;
      p.ver = m.ver;
      p.id = newId();
      return old;
    },
    /** Starts a pod in an empty slot. */
    add(i: number) {
      const p = pods[i];
      if (p.on) return;
      Object.assign(p, { on: true, deadUntil: 0, readyAt: m.now + 0.7, ver: m.ver });
      shrinkAt = m.now + 7; // give it a moment before the autoscaler takes it back
      m.log("scale  +1 by hand");
    },
    /** Rolls a new version out one pod at a time. A newer rollout replaces one still running. */
    ship() {
      m.ver++;
      rollout = m.live().map((pod, k) => ({ at: m.now + k * 0.42, pod }));
      m.log(`deploy v1.4.${m.ver}  rolling`);
    },
    setRole(role: Role) {
      m.role = role;
      m.log(`auth role=${role}`);
    },
    toggleOffline() {
      m.offline = !m.offline;
      m.log(
        m.offline
          ? "net  offline, outbox open"
          : `net  online, sending ${m.outbox.length} from outbox`,
      );
    },
    toggleIndex() {
      m.indexed = !m.indexed;
      m.log(m.indexed ? "CREATE INDEX CONCURRENTLY" : "DROP INDEX orders_user_idx");
    },
    toggleSpike() {
      m.rps = m.spiking() ? CALM_RPS : SPIKE_RPS;
      m.log(`load ${m.rps} req/s`);
    },
  };

  /** Every 1.3 s: up by at most 3 pods, down one at a time once the load has stayed low. */
  function autoscale() {
    if (m.now < scaleAt) return;
    scaleAt = m.now + 1.3;
    let n = m.scheduled();
    const want = clamp(Math.ceil((n * m.util) / TARGET_UTIL), MIN_PODS, MAX_PODS);
    if (want > n) {
      const to = Math.min(want, n + 3);
      shrinkAt = m.now + 5;
      m.log(`hpa  in-flight ${Math.round(Math.min(m.util, 9.99) * 100)}%  scale ${n} to ${to}`);
      for (const p of pods) {
        if (n >= to) break;
        if (p.on) continue;
        Object.assign(p, { on: true, deadUntil: 0, readyAt: m.now + 1, ver: m.ver });
        n++;
      }
    } else if (want < n && m.now > shrinkAt && m.live().length >= MIN_PODS) {
      shrinkAt = m.now + 1.2;
      const last = pods.findLastIndex((p) => p.on);
      pods[last].on = false;
      m.log(`hpa  scale ${n} to ${n - 1}`);
    }
  }

  return m;
}
