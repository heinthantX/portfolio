import { RINGS, ROOT, rowNumber, SCREENS, SLOTS, Y } from "./geometry";
import type { Hit } from "./hit";
import type { Query, Req } from "./log";
import type { Vec } from "./math";
import { type Kept, MAX_PODS, type Model, ROWS, type Role } from "./model";
import { type Particles, scatterPod, tossPod } from "./particles";
import { planLookup, planTrip, posAt } from "./requests";
import { ringOf, type Scene } from "./scene";
import { press } from "./screens";
import {
  heldLine,
  lookupLine,
  movedLine,
  newRequest,
  REFUSALS,
  savedLine,
  scans,
  settle,
  success,
  unseen,
} from "./traffic";
import type { Action, Line } from "./views";

const NEXT_ROLE: Record<Role, Role> = { viewer: "editor", editor: "admin", admin: "viewer" };
const rows = ROWS.toLocaleString("en");
/**
 * What people do in the two apps, request by request. After an order the app also loads the list
 * again, so together these come close to the shares in traffic.ts.
 */
const VISITS: Query[][] = [
  ["me", "list", "order"],
  ["list", "products", "insert"],
  ["list", "products"],
];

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
  /** share of the next dot that has arrived */
  let due = 0;
  let drainIn = 0;

  /** Makes a place on a full screen: background traffic goes before what the visitor sent. */
  function makeRoom() {
    if (!v.full()) return;
    const [gone] = v.trips.splice(
      Math.max(
        0,
        v.trips.findIndex((q) => !q.own),
      ),
      1,
    );
    v.finish(gone);
  }

  /**
   * Sends one request, or keeps it on the device while offline. `own` is an order the visitor
   * places. `req` is a request that is there already: a press on a screen, one out of the outbox,
   * or a retry. `home` is where on the screen it leaves from.
   */
  function send({
    own = false,
    deny = null as number | null,
    screen = rnd() < 0.5 ? 0 : 1,
    order = null as Kept["order"],
    req = null as Req | null,
    home = undefined as Vec | undefined,
  } = {}) {
    const query = own || deny === 2 || m.offline ? "insert" : undefined;
    const r = req ?? newRequest({ screen, own, query, bad: deny === 2 }, rnd);
    if (m.offline) {
      if (m.save(own, screen, r)) heldLine(m, r);
      return;
    }
    r.held = false;
    const refusedAt = deny === 0 ? 0 : m.role === "viewer" && r.method === "POST" ? 1 : deny;
    const o = order ?? (own ? m.order("sending") : null);
    if (o) o.state = "sending";
    const pod = m.pick();
    const busy = rnd() * 100 < m.overload;
    if (v.reduced) {
      // nothing travels: the answer is there at once
      const status = refusedAt !== null ? REFUSALS[refusedAt] : busy ? 503 : success(r);
      if (refusedAt === null) r.pod = m.pods[pod].id;
      settle(m, r, o, status, rnd)();
      return;
    }
    if (v.full() && !o && !req) {
      unseen(m, rnd);
      return;
    }
    makeRoom();
    v.button[screen] = Math.max(v.button[screen], 0.3);
    const reach = busy ? "busy" : r.cached ? "cache" : scans(m, r) ? "scan" : "row";
    const plan = planTrip({ screen, deny: refusedAt, pod, reach, spin: v.spin, rnd, home });
    v.trips.push({ t: 0, screen, own: r.own, home, order: o, req: r, ...plan });
  }

  /** what the person at each screen does next */
  const plans: Query[][] = [[], []];
  /** The next drawn request of the background traffic: a step of somebody's visit. */
  function visit() {
    if (v.full()) {
      unseen(m, rnd);
      return;
    }
    const placed = m.refresh.shift();
    const screen = placed ?? (rnd() < 0.5 ? 0 : 1);
    if (!plans[screen].length) plans[screen] = [...VISITS[Math.floor(rnd() * VISITS.length)]];
    const query = placed === undefined ? plans[screen].shift() : "list";
    const order = query === "order" ? m.newest[screen] : 0;
    if (order) m.newest[screen] = 0;
    send({ req: newRequest({ screen, query, order }, rnd), screen });
  }

  /** The visitor's next request leaves from the other screen, unless they picked one. */
  function pickScreen(screen = 1 - v.sender) {
    v.sender = screen;
    v.button[screen] = 1;
    return screen;
  }

  function order(on?: number, home?: Vec) {
    send({ own: true, screen: pickScreen(on), home });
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

  /** The visitor pressed a part of a screen, and the app asks for what that part shows. */
  function use(h: Hit) {
    const screen = h.kind === "phone" ? 0 : 1;
    const { query, order: n } = press(m, h);
    const home = { x: h.x, y: h.y, z: h.z };
    v.screenWave(h.x, h.y);
    if (query === "insert") {
      order(screen, home);
      return;
    }
    v.sender = screen;
    const req = newRequest({ screen, own: true, query, order: n }, rnd);
    if (m.offline) {
      savedLine(m, req);
      say({
        lead: "You can still read offline.",
        text: "The screen shows the copy saved on the device. Only new orders wait for the network.",
      });
      return;
    }
    send({ req, screen, home });
    if (query === "products")
      say({
        lead: "Opening the products.",
        text: req.cached
          ? "Redis has the list ready, so the database never sees this request."
          : "The copy in Redis has expired, so this time Postgres answers.",
      });
    else if (query === "me")
      say({
        lead: "Opening your profile.",
        text: `Your role is ${m.role}. The API still checks it on every request.`,
      });
    else if (query === "order")
      say({
        lead: `Opening order #${n}.`,
        text: "The database finds it by its id, so it reads one row.",
      });
    else
      say(
        m.indexed
          ? {
              lead: "Refreshing your orders.",
              text: "The index leads straight to your 20 newest orders.",
            }
          : {
              lead: "Refreshing your orders, slowly.",
              text: `With no index the database reads all ${rows} rows to find your 20.`,
            },
      );
  }

  function kill(i: number) {
    const here = v.trips.filter((q) => q.pod === i);
    // these have their answer already, so it is logged before the pod goes
    for (const q of here) if (q.t >= q.out) v.finish(q);
    const open = here.filter((q) => q.t < q.out);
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
      const { screen, reach, home } = q;
      const pod = m.pick();
      Object.assign(q, planTrip({ screen, deny: null, pod, reach, spin: v.spin, rnd, home, from }));
      if (q.req?.pod) movedLine(m, q.req, m.pods[pod].id);
    }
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
      v.trips.push({ t: 0, screen: 0, own: true, order: null, req: null, ...plan });
    }
    lookupLine(m, no);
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
      say({
        lead: "14 requests at once.",
        text: "The limit is 10, so the last 4 get a 429 at the first ring. Their app waits a second and sends them again.",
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
        text: "Each new pod starts beside an old one, which stops only when the new one is ready. No request is dropped.",
      });
    },
    index() {
      const stopped = m.building > 0;
      m.toggleIndex();
      if (stopped)
        say({ lead: "Build stopped.", text: `Listing orders still reads all ${rows} rows.` });
      else if (m.building)
        say({
          lead: "Building the index.",
          text: "It takes a moment. The table stays open for reads and writes while Postgres builds it.",
        });
      else
        say({
          lead: `Listing orders now reads all ${rows} rows.`,
          text: "Lookups by id stay fast. Watch p95: more pods won't help, the lists all wait on the same scan.",
        });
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
      if (h.kind === "ui" || h.kind === "phone") use(h);
      else if (h.kind === "pod") kill(h.i);
      else if (h.kind === "slot") addPod(h.i);
      else if (h.kind === "row") lookup(h.x, h.z);
      else if (h.kind === "ring") {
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
      const loss = (a === "index" && !m.indexed && !m.building) || (a === "offline" && m.offline);
      v.burst(at, v.small ? 12 : 26, loss, 3);
      if (a === "spike") v.ringKick.fill(1);
      else if (ringOf(a) >= 0) v.ringKick[ringOf(a)] = 1;
      else if (a === "order") v.screenWave(at.x, at.y);
      else if (a === "index") v.diskWave(0, 0);
    },

    /** The system comes on screen in pieces: nothing runs yet. */
    close() {
      v.open = false;
      due = 0;
      m.forget();
    },
    /**
     * It stands. One order goes through every layer first, and the traffic starts when that order
     * reaches the rows (scene.ts). With one layer open, or nothing to watch, it starts at once.
     */
    open() {
      const watch = !v.reduced && !m.offline && !v.focus;
      // a viewer's order would turn back at the gate
      const query = m.role === "viewer" ? "list" : "insert";
      const req = newRequest({ screen: 1, query }, rnd);
      if (!m.offline && (watch || v.reduced)) send({ req, screen: 1 });
      if (watch) v.button[1] = 1;
      v.lead = watch ? (v.trips.findLast((q) => q.req === req) ?? null) : null;
      v.open = !v.lead;
    },

    /** Background traffic, the flood and the outbox, a frame at a time. */
    tick(dt: number, drawn: boolean) {
      if (!v.open) return;
      // while a layer is being put back the traffic is only counted
      if (!drawn) {
        for (let n = m.arrivals(dt); n > 0; n--) unseen(m, rnd);
        return;
      }
      if (flood.length) {
        floodIn -= dt;
        if (floodIn <= 0) {
          // the limit counts per client, so all 14 come from one screen
          send({ deny: flood.shift() ? 0 : null, screen: 1 });
          floodIn = 0.055;
        }
      }
      // every request that arrives is answered and counted; one in so many is also drawn and logged
      for (let n = m.arrivals(dt); n > 0; n--) {
        due += 1 / m.oneIn();
        if (due < 1 || v.reduced) unseen(m, rnd);
        else visit();
        if (due >= 1) due -= 1;
      }
      if (m.offline && !v.reduced) {
        nextIn -= dt;
        if (nextIn <= 0) {
          send();
          nextIn = 0.45 * (0.6 + rnd() * 0.8);
        }
      }
      const again = m.offline ? -1 : m.retries.findIndex((r) => r.at <= m.now);
      if (again >= 0) {
        const [{ req, order }] = m.retries.splice(again, 1);
        send({ req, order, screen: req.screen });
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
