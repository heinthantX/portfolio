import { RINGS, ROOT, rowNumber, SCREENS, SLOTS, Y } from "./geometry";
import type { Hit } from "./hit";
import type { Vec } from "./math";
import { type Kept, MAX_PODS, type Model, queryMs, ROWS, type Role } from "./model";
import { type Particles, scatterPod, tossPod } from "./particles";
import { planLookup, planTrip, posAt } from "./requests";
import { ringOf, type Scene } from "./scene";
import type { Action, Line } from "./views";

const NEXT_ROLE: Record<Role, Role> = { viewer: "editor", editor: "admin", admin: "viewer" };
const rows = ROWS.toLocaleString("en");

export type Actions = ReturnType<typeof createActions>;

/** What the visitor (or the tour) can do to the system. Every action answers with a status line. */
export function createActions(
  m: Model,
  v: Scene,
  p: Particles,
  rnd: () => number,
  say: (line: Line) => void,
) {
  /** requests of a flood still to send: true for those over the limit */
  let flood: boolean[] = [];
  let floodIn = 0;
  let nextIn = 0;
  let drainIn = 0;

  /** Makes a place on a full screen: background traffic goes before a visitor's order does. */
  function makeRoom() {
    if (!v.full()) return;
    const [gone] = v.trips.splice(
      Math.max(
        0,
        v.trips.findIndex((q) => !q.order),
      ),
      1,
    );
    if (gone.order) Object.assign(gone.order, { state: "confirmed", ms: Math.round(m.p95) });
  }

  /** Sends one request. `own` ones are the visitor's: bigger, and listed as an order. */
  function send({
    own = false,
    deny = null as number | null,
    screen = rnd() < 0.5 ? 0 : 1,
    order = null as Kept["order"],
  } = {}) {
    if (m.offline) return m.save(own, screen);
    const refusedAt = deny === 0 ? 0 : m.role === "viewer" ? 1 : deny;
    const o = order ?? (own ? m.order("sending") : null);
    if (v.reduced) {
      if (!o) return;
      o.state = refusedAt === null ? "confirmed" : refusedAt === 1 ? "403 refused" : "422 refused";
      o.ms = Math.round(m.p95);
      return;
    }
    const pod = m.pick();
    if (pod < 0 && refusedAt === null) return;
    if (v.full() && !o) return;
    makeRoom();
    v.button[screen] = Math.max(v.button[screen], 0.3);
    const plan = planTrip({ screen, deny: refusedAt, pod, indexed: m.indexed, spin: v.spin, rnd });
    v.trips.push({ t: 0, screen, own: o !== null, order: o, ...plan });
  }

  /** The visitor's next request leaves from the other screen, unless they picked one. */
  function pickScreen(screen = 1 - v.sender) {
    v.sender = screen;
    v.button[screen] = 1;
    return screen;
  }

  function order(on?: number) {
    send({ own: true, screen: pickScreen(on) });
    if (m.offline)
      say({
        lead: "Saved on the device.",
        text: "The screen already shows the order. It sends when the network is back.",
      });
    else if (m.role === "viewer")
      say({
        lead: "403.",
        text: "A viewer can't place orders, so the API stops it before any code runs.",
      });
    else
      say({
        lead: "Order sent.",
        text: "The screen updates at once, then waits for the server to agree.",
      });
  }

  function kill(i: number) {
    const open = v.trips.filter((q) => q.pod === i && q.t < q.out);
    const id = m.kill(i);
    if (!id) {
      say({ text: "That is the last pod standing. Give the others a second to come back." });
      return;
    }
    v.lift[i] = 0;
    if (!v.reduced) scatterPod(p, i, rnd);
    v.burst({ x: SLOTS[i].x, y: Y.pod, z: SLOTS[i].z }, v.small ? 26 : 60, false, 4.5);
    for (let k = 0; k < MAX_PODS; k++) if (k !== i) v.glow[k] = Math.max(v.glow[k], 0.9);
    // its open requests carry on from where they are, on a pod that is still up
    for (const q of open) {
      const at = posAt(q.path, q.t, { x: 0, y: 0, z: 0 });
      const from = { at, t: q.t };
      const { indexed } = m;
      const route = { screen: q.screen, deny: null, pod: m.pick(), indexed, spin: v.spin };
      Object.assign(q, planTrip({ ...route, rnd, from }));
    }
    m.log(`pod/${id}  killed`);
    m.log(`retry ${open.length} in flight, 0 lost`);
    const moved = open.length
      ? `Its ${open.length} open request${open.length > 1 ? "s were" : " was"} retried on another pod.`
      : "Its traffic moved to the other pods.";
    say({ lead: `Pod ${id} is gone.`, text: `${moved} Kubernetes is already starting a new one.` });
  }

  function addPod(i: number) {
    m.add(i);
    v.glow[i] = 1.6;
    if (!v.reduced) tossPod(p, i, 1, 3, rnd);
    say({
      lead: "You added a pod.",
      text: "It takes traffic once its health check passes. If it isn't needed, the autoscaler removes it.",
    });
  }

  function lookup(x: number, z: number) {
    const no = rowNumber(x, z);
    v.diskWave(x, z);
    if (!v.reduced) {
      makeRoom();
      const plan = planLookup(x, z, m.indexed, v.spin);
      v.trips.push({ t: 0, screen: 0, own: true, order: null, ...plan });
    }
    m.log(`select  row ${no}  ${queryMs(m.indexed)} ms`);
    say(
      m.indexed
        ? {
            lead: `Row ${no}, found in 3 hops.`,
            text: "The index goes straight to it, so the database reads a few pages and not a million rows.",
          }
        : {
            lead: `Row ${no}, the slow way.`,
            text: `With no index the database reads all ${rows} rows to find it.`,
          },
    );
  }

  function setRole(role: Role) {
    m.setRole(role);
    say(
      role === "viewer"
        ? {
            lead: "Signed in as a viewer.",
            text: "Orders are refused with a 403 at the second ring, before they cost anything.",
          }
        : {
            lead: `Signed in as an ${role}.`,
            text: "The same check now lets orders through.",
          },
    );
  }

  const run: Record<Action, () => void> = {
    order: () => order(),
    offline() {
      m.toggleOffline();
      say(
        m.offline
          ? {
              lead: "No network.",
              text: "Each screen keeps its orders in an outbox, in the order they were made.",
            }
          : {
              lead: "Back online.",
              text: "The outbox drains in order. Each order has its own key, so a repeat never charges twice.",
            },
      );
    },
    viewer: () => setRole("viewer"),
    editor: () => setRole("editor"),
    admin: () => setRole("admin"),
    bad() {
      if (m.offline) m.toggleOffline();
      send({ own: true, deny: 2, screen: pickScreen() });
      if (m.role === "viewer") {
        say({
          lead: "403, not 422.",
          text: "The role ring comes first, so a viewer never gets as far as the schema check.",
        });
        return;
      }
      m.badUntil = m.now + 6;
      m.log("422  /orders  qty: expected number");
      say({
        lead: "422 at the third ring.",
        text: "The schema check refuses the bad payload and names the field, so it never reaches a handler.",
      });
    },
    flood() {
      if (m.offline) m.toggleOffline();
      flood = Array.from({ length: 14 }, (_, k) => k >= 10);
      m.limitedUntil = m.now + 6;
      v.denied[0] = 1;
      m.log("429  4 of 14 over the limit");
      say({
        lead: "14 requests at once.",
        text: "The limit is 10, so the last 4 get a 429 at the first ring.",
      });
    },
    kill: () => kill(aim() < 0 ? m.pick() : v.target),
    spike() {
      m.toggleSpike();
      if (!m.spiking())
        say({ lead: "Traffic is calm.", text: "Extra pods are removed one at a time." });
      else if (m.indexed)
        say({
          lead: "60 times the traffic.",
          text: "The autoscaler adds pods until under 70% of their workers are busy.",
        });
      else
        say({
          lead: "60 times the traffic with no index.",
          text: "All 12 pods end up waiting on the database, so requests start to fail.",
        });
    },
    ship() {
      m.ship();
      say({
        lead: `v1.4.${m.ver} is rolling out.`,
        text: "One pod at a time, and each must pass its health check before the next. No request is dropped.",
      });
    },
    index() {
      m.toggleIndex();
      say(
        m.indexed
          ? {
              lead: "Index is back.",
              text: `Three hops to the right row instead of ${rows} reads.`,
            }
          : {
              lead: `Every query now reads all ${rows} rows.`,
              text: "Watch p95. Adding pods won't help much: they all wait on the same scan.",
            },
      );
    },
    lookup() {
      const a = rnd() * Math.PI * 2;
      const r = 1.2 + rnd() * 2.6;
      lookup(Math.cos(a) * r, Math.sin(a) * r);
    },
  };

  /** The pod "Kill a pod" hits next. Stays the same while it is up; -1 when only one is left. */
  function aim() {
    if (m.live().length < 2) v.target = -1;
    else if (v.target < 0 || !m.up(v.target)) v.target = m.pick();
    return v.target;
  }

  return {
    run,
    kill,
    aim,

    /** The visitor hit a part of the system. */
    hit(h: Hit) {
      v.burst(h, v.small ? 10 : 22, false, 2.6);
      if (h.kind === "ui" || h.kind === "phone") {
        v.screenWave(h.x, h.y);
        order(h.kind === "phone" ? 0 : 1);
      } else if (h.kind === "pod") kill(h.i);
      else if (h.kind === "slot") addPod(h.i);
      else if (h.kind === "row") lookup(h.x, h.z);
      else {
        v.ringKick[h.i] = 1;
        if (h.i === 0) run.flood();
        else if (h.i === 1) setRole(NEXT_ROLE[m.role]);
        else run.bad();
      }
    },

    /** Where a control's bolt lands. */
    goal(a: Action): Vec {
      if (a === "order" || a === "offline") return SCREENS[v.sender];
      if (a === "kill" && v.target >= 0)
        return { x: SLOTS[v.target].x, y: Y.pod, z: SLOTS[v.target].z };
      if (a === "ship" || a === "kill") return { x: 0, y: Y.pod, z: 0 };
      if (a === "index" || a === "lookup") return ROOT;
      if (a === "spike") return { x: 0, y: Y.api + RINGS[0].y, z: 0 };
      const ring = RINGS[ringOf(a)];
      return { x: 0, y: Y.api + ring.y, z: ring.r };
    },

    /** A bolt reached its goal. */
    land(a: Action, at: Vec) {
      const loss = (a === "index" && !m.indexed) || (a === "offline" && m.offline);
      v.burst(at, v.small ? 12 : 26, loss, 3);
      if (a === "spike") v.ringKick.fill(1);
      else if (ringOf(a) >= 0) v.ringKick[ringOf(a)] = 1;
      else if (a === "order") v.screenWave(at.x, at.y);
      else if (a === "index") v.diskWave(0, 0);
    },

    /** Background traffic, the flood and the outbox, a frame at a time. */
    tick(dt: number) {
      if (flood.length) {
        floodIn -= dt;
        if (floodIn <= 0) {
          // the limit counts per client, so all 14 come from one screen
          send({ deny: flood.shift() ? 0 : null, screen: 1 });
          floodIn = 0.055;
        }
      }
      if (!v.reduced) {
        nextIn -= dt;
        if (nextIn <= 0) {
          send();
          nextIn = (m.offline ? 0.45 : m.spiking() ? 0.075 : 0.42) * (0.6 + rnd() * 0.8);
        }
      }
      if (!m.offline && m.outbox.length) {
        drainIn -= dt;
        if (drainIn <= 0) {
          send(m.drain() ?? {});
          drainIn = 0.09;
        }
      }
    },
  };
}
