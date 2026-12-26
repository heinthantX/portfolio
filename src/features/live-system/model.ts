import { KEEP, type Line, type Note, type Req, stamp } from "./log";
import { clamp, ease, mix } from "./math";
import { createMeter, type Reading } from "./meter";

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
/** Shares of the traffic: lists of orders by user, the one query that needs the index, and new orders. */
export const LIST_SHARE = 0.4;
export const WRITE_SHARE = 0.15;

export type Role = "viewer" | "editor" | "admin";
export type OrderState =
  | "sending"
  | "saved on device"
  | "confirmed"
  | "trying again"
  | "403 refused"
  | "422 refused";

export interface Pod {
  /** its full name: deployment, replica set, pod */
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
  /** what to send, with its idempotency key */
  req: Req | null;
}

/** Milliseconds the orders query takes: an index lookup, or a scan of every row. */
export const queryMs = (indexed: boolean) => (indexed ? 3 : 412);

/**
 * Load on `pods` pods at `rps` requests a second: share of busy workers, the wait for one and the
 * share of requests that fail. Waiting time is Sakasegawa's approximation for an M/M/c queue.
 */
export function load(rps: number, pods: number, indexed: boolean) {
  const service = APP_MS + mix(queryMs(true), queryMs(indexed), LIST_SHARE);
  const c = Math.max(1, pods) * CONC;
  const util = (rps * service) / 1000 / c;
  const q = Math.min(util, 0.985);
  const wait = (service * q ** (Math.sqrt(2 * (c + 1)) - 1)) / (c * (1 - q));
  return {
    util,
    /** ms a request waits for a free worker, on average */
    wait: util > 1 ? Math.min(1200, wait * (1 + (util - 1) * 2)) : wait,
    failed: util > 1 ? (1 - 1 / util) * 100 : 0,
  };
}

export type Model = ReturnType<typeof createModel>;

/** The letters Kubernetes makes names from: no vowels, so no words. */
const SAFE = "bcdfghjklmnpqrstvwxz2456789";
/** Seconds until a pod is ready: started again after a kill, by the autoscaler, or by hand. */
const RESTART = 2.4;
/** Seconds until the new pod of a rollout is ready, and until one is replaced where it stands. */
const SURGE = 0.7;
const IN_PLACE = 0.42;
/** Seconds Postgres needs to build the index, while the table stays open for reads and writes. */
const BUILD = 2.4;
const CREATE = "CREATE INDEX CONCURRENTLY orders_user_idx ON orders (user_id, created_at DESC)";
const DROP = "DROP INDEX CONCURRENTLY orders_user_idx";

export function createModel(
  rnd: () => number,
  onRolled: (pod: number) => void = () => {},
  clock: () => number = Date.now,
) {
  const letters = (n: number) =>
    Array.from({ length: n }, () => SAFE[Math.floor(rnd() * SAFE.length)]).join("");
  /** the replica set: every version has its own */
  let hash = "7d9f6c8b5";
  const newId = () => `api-${hash}-${letters(5)}`;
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
  /** pods of the old version still to replace, and the pair that changes places right now */
  let rollout: number[] = [];
  let swap: { old: number; fresh: number; at: number } | null = null;
  /** cluster events still to come */
  let events: { at: number; pod: number; id: string; text: string; facts: Line["facts"] }[] = [];
  const logs: Line[] = [];
  let written = 0;
  let lastOrder = 1041;
  const meter = createMeter();
  /** the traffic without its waves, and the wave on it: people do not click in step */
  let base = CALM_RPS;
  let wave = 0;

  const m = {
    now: 0,
    pods,
    orders,
    /** the last `KEEP` lines, newest last */
    logs,
    /** what the traffic settles at, and what arrives right now */
    rps: CALM_RPS,
    rate: CALM_RPS,
    /** read from the answered requests a few times a second */
    seen: { rps: 0, p95: 0, failed: 0, pods: [] } as Reading,
    /** what the last list of orders took in the database, ms */
    listMs: 3,
    /** the index is being built until this time; 0 when it is not */
    building: 0,
    /** the newest answer to an order, for the checks of the API tab */
    write: null as Req | null,
    /** screens that load their orders again, because one of them was just placed */
    refresh: [] as number[],
    /** the order each screen placed last, 0 for none */
    newest: [0, 0],
    /** the request the trace shows */
    traced: null as Req | null,
    offline: false,
    role: "editor" as Role,
    indexed: true,
    ver: 2,
    /** oldest first */
    outbox: [] as Kept[],
    util: 0,
    /** ms a request waits for a free worker */
    wait: 0,
    /** the schema ring shows its refusal, and the rate limit its overflow, until these times */
    badUntil: 0,
    limitedUntil: 0,
    /** percent of the requests no worker is free for */
    overload: 0,
    /** requests an app sends again when the time comes */
    retries: [] as { at: number; req: Req; order: Order | null }[],

    log(note: Note) {
      logs.push({ n: ++written, time: stamp(clock()), ...note });
      if (logs.length > KEEP) logs.shift();
    },
    /** The number of the next order, whoever makes it. */
    number: () => ++lastOrder,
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
    /** How many requests came in during the last `dt` seconds. Random, as arrivals are. */
    arrivals(dt: number) {
      if (m.offline) return 0;
      const mean = m.rate * dt;
      const limit = Math.exp(-mean);
      let n = 0;
      for (let p = rnd(); p > limit; p *= rnd()) n++;
      return n;
    },
    /** Of so many requests one is drawn as a dot and written to the log. */
    oneIn: () => (m.spiking() ? 180 : 16),
    /** An answer left the server: the numbers on screen are made of these. */
    count: (ms: number, status: number, pod: number) => meter.add(m.now, ms, status < 300, pod),
    measure() {
      m.seen = meter.read(m.now);
    },
    /** Nothing has run yet: no load, no numbers. The traffic then grows from nothing. */
    forget() {
      meter.reset();
      base = 0;
      Object.assign(m, { rate: 0, util: 0, overload: 0, wait: 0, traced: null });
      m.measure();
    },

    /** Advances time. `running` is false while there is no traffic: no load, no scaling. */
    step(dt: number, running = true) {
      m.now += dt;
      for (const p of pods) {
        if (!p.deadUntil || m.now < p.deadUntil) continue;
        p.deadUntil = 0;
        p.readyAt = m.now;
      }
      if (m.building && m.now >= m.building) {
        m.building = 0;
        m.indexed = true;
        m.log({
          source: "db",
          who: "postgres",
          text: `LOG duration: ${(BUILD * 1000 + rnd() * 90).toFixed(1)} ms  ${CREATE}`,
          tone: "ok",
          code: [["statement", CREATE]],
        });
      }
      const due = events.filter((e) => e.at <= m.now);
      if (due.length) {
        events = events.filter((e) => e.at > m.now);
        // a pod that was killed or removed meanwhile has no more to say
        for (const { pod, id, text, facts } of due.sort((a, b) => a.at - b.at))
          if (pods[pod].on && pods[pod].id === id) kube(`pod/${id}`, text, facts);
      }
      stepRollout();
      if (!running) return;
      base = mix(base, m.rps, ease(dt, 1.8));
      const swing = m.spiking() ? 0.09 : 0.2;
      wave += -wave * dt * 0.35 + swing * Math.sqrt(dt * 0.7) * (rnd() + rnd() + rnd() - 1.5) * 2;
      m.rate = base * clamp(1 + wave, 0.45, 1.7);
      const now = load(m.offline ? 0 : m.rate, m.live().length, m.indexed);
      m.util = now.util;
      m.overload = now.failed;
      m.wait = mix(m.wait, now.wait, ease(dt, 3.7));
      autoscale();
    },

    order(state: OrderState): Order {
      const o = { n: m.number(), state };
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
    /** Keeps a request on the device. False when there is no room for it. */
    save(own: boolean, screen: number, req: Req | null = null) {
      const order = own ? m.order("saved on device") : null;
      if (m.outbox.length >= OUTBOX_MAX) {
        if (!order) return false;
        // full: background traffic makes room for the visitor's order
        const spare = m.outbox.findIndex((q) => !q.order);
        m.outbox.splice(Math.max(0, spare), 1);
      }
      m.outbox.push({ screen, order, req });
      return true;
    },

    /** Kills a pod that takes traffic; null when it is not up or is the last one standing. */
    kill(i: number): string | null {
      const p = pods[i];
      if (!p || !m.up(i) || m.live().length < 2) return null;
      const old = p.id;
      p.deadUntil = m.now + RESTART;
      p.ver = m.ver;
      p.id = newId();
      kube(`pod/${old}`, "Killing  Stopping container api", [["reason", "deleted by hand"]]);
      born(i, RESTART);
      return old;
    },
    /** Starts a pod in an empty slot. */
    add(i: number) {
      const p = pods[i];
      if (p.on) return;
      place(i, 0.7);
      shrinkAt = m.now + 7; // give it a moment before the autoscaler takes it back
    },
    /**
     * Rolls a new version out one pod at a time: the new pod starts beside the old one, which stops
     * once the new one is ready. A newer rollout replaces one still running.
     */
    ship() {
      m.ver++;
      hash = letters(9);
      rollout = pods.flatMap((p, i) => (p.on ? [i] : []));
      swap = null;
      kube("deployment/api", `ScalingReplicaSet  Scaled up replica set api-${hash} to 1`, [
        ["image", `api:1.4.${m.ver}`],
        ["strategy", "RollingUpdate, maxUnavailable 0, maxSurge 1"],
      ]);
    },
    setRole(role: Role) {
      m.role = role;
      app(`signed in again, role=${role}`);
    },
    toggleOffline() {
      m.offline = !m.offline;
      app(
        m.offline
          ? "network lost, new orders go to the outbox"
          : `network is back, sending ${m.outbox.length} from the outbox in order`,
        m.offline ? "bad" : "ok",
      );
    },
    toggleIndex() {
      // it is dropped at once, but takes a moment to build, and a build can be stopped
      const text = m.building
        ? "ERROR: canceling statement due to user request"
        : `LOG statement: ${m.indexed ? DROP : CREATE}`;
      const sql = m.indexed ? DROP : CREATE;
      m.building = m.indexed || m.building ? 0 : m.now + BUILD;
      m.indexed = false;
      const tone = m.building ? "ok" : "warn";
      m.log({ source: "db", who: "postgres", text, tone, code: [["statement", sql]] });
    },
    toggleSpike() {
      m.rps = m.spiking() ? CALM_RPS : SPIKE_RPS;
      m.log({
        source: "api",
        who: "gateway",
        text: `traffic is going to ${m.rps.toLocaleString("en")} req/s`,
        tone: m.spiking() ? "warn" : "ok",
      });
    },
  };

  function kube(who: string, text: string, facts?: Line["facts"]) {
    m.log({ source: "k8s", who, text, facts });
  }
  function app(text: string, tone?: Line["tone"]) {
    m.log({ source: "app", who: "apps", text, tone });
  }
  /** What Kubernetes reports about a new pod, step by step, until it is ready. */
  function born(pod: number, ready: number) {
    const { id, ver } = pods[pod];
    const node = `node-${1 + (pod % 3)}`;
    kube(`replicaset/${id.slice(0, id.lastIndexOf("-"))}`, `SuccessfulCreate  Created pod: ${id}`);
    const steps: [share: number, text: string][] = [
      [0.12, `Scheduled  Successfully assigned default/${id} to ${node}`],
      [0.35, `Pulled  Container image "api:1.4.${ver}" already present on machine`],
      [0.5, "Started  Started container api"],
      [1, "Ready  Readiness probe passed, takes traffic"],
    ];
    const facts: Line["facts"] = [
      ["node", node],
      ["image", `api:1.4.${ver}`],
    ];
    for (const [share, text] of steps)
      events.push({ at: m.now + ready * share, pod, id, text, facts });
  }
  /** Fills an empty slot. */
  function place(i: number, ready: number) {
    const p = pods[i];
    Object.assign(p, { id: newId(), on: true, deadUntil: 0, readyAt: m.now + ready, ver: m.ver });
    born(i, ready);
  }
  /** One step of a rollout: a new pod beside an old one, then the old one goes. */
  function stepRollout() {
    if (swap) {
      const { old, fresh, at } = swap;
      if (m.now < at) return;
      if (!pods[fresh].on) rollout.unshift(old);
      else if (!m.up(fresh)) return;
      else if (old !== fresh && pods[old].on) {
        pods[old].on = false;
        gone(pods[old].id);
      }
      swap = null;
      if (!rollout.length) kube("deployment/api", 'deployment "api" successfully rolled out');
    }
    // a pod that was removed, or killed and started again since, has nothing left to replace
    let old = rollout.shift();
    while (old !== undefined && (!pods[old].on || pods[old].ver === m.ver)) old = rollout.shift();
    if (old === undefined) return;
    shrinkAt = Math.max(shrinkAt, m.now + 2);
    const free = pods.findIndex((p) => !p.on);
    if (free >= 0) place(free, SURGE);
    else {
      // a full cluster has no room for one more
      const before = pods[old].id;
      Object.assign(pods[old], { id: newId(), ver: m.ver });
      kube(`pod/${pods[old].id}`, "Ready  Readiness probe passed, takes traffic", [
        ["image", `api:1.4.${m.ver}`],
      ]);
      gone(before);
    }
    const fresh = free >= 0 ? free : old;
    swap = { old, fresh, at: m.now + (free >= 0 ? SURGE : IN_PLACE) };
    onRolled(fresh);
  }
  const gone = (id: string) =>
    kube(`pod/${id}`, "Killing  Stopping container api", [["reason", "replaced by the rollout"]]);
  kube("deployment/api", `Available  ${MIN_PODS} of ${MIN_PODS} pods ready`);

  /** Every 1.3 s: up by at most 3 pods, down one at a time once the load has stayed low. */
  function autoscale() {
    if (m.now < scaleAt) return;
    scaleAt = m.now + 1.3;
    let n = m.scheduled();
    // like the real one, it lets 10% over or under the target pass
    const off = m.util / TARGET_UTIL;
    const want = Math.abs(off - 1) < 0.1 ? n : clamp(Math.ceil(n * off), MIN_PODS, MAX_PODS);
    if (want > n) {
      const to = Math.min(want, n + 3);
      shrinkAt = m.now + 5;
      kube("hpa/api", `SuccessfulRescale  New size: ${to}; reason: workers above target`, [
        ["busy workers", `${Math.round(Math.min(m.util, 9.99) * 100)}%`],
        ["target", `${TARGET_UTIL * 100}%`],
        ["pods", `${n} → ${to}`],
      ]);
      for (const [i, p] of pods.entries()) {
        if (n >= to) break;
        if (p.on) continue;
        place(i, 1);
        n++;
      }
    } else if (want < n && m.now > shrinkAt && m.live().length >= MIN_PODS) {
      shrinkAt = m.now + 1.2;
      const last = pods.findLastIndex((p) => p.on);
      pods[last].on = false;
      kube("hpa/api", `SuccessfulRescale  New size: ${n - 1}; reason: all metrics below target`);
      kube(`pod/${pods[last].id}`, "Killing  Stopping container api");
    }
  }

  return m;
}
