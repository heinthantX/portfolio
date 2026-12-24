import { rowNumber } from "./geometry";
import type { Hit } from "./hit";
import { type Model, queryMs } from "./model";
import type { Trip } from "./requests";
import { press, pressHint } from "./screens";
import { roundTrip } from "./traffic";

export type Tone = "good" | "bad" | "wait";
export interface Row {
  label: string;
  value: string;
  tone?: Tone;
}

/** The steps of the overview's trace. */
export const SPANS = ["screen", "network", "checks", "handler", "sql"];

/** One step of the trace: its text, and its bar as shares of the whole. */
export interface Span {
  value: string;
  start: number;
  width: number;
}

export function trace(m: Model): Span[] {
  const sql = queryMs(m.indexed);
  const times = [8, 28, 3, Math.max(11, m.p95 - 36 - sql * 1.5), sql];
  // where the request stops, and what the trace says there
  const stop = m.offline ? 1 : m.role === "viewer" ? 2 : times.length;
  const word = m.offline ? "offline" : "403";
  const total = times.slice(0, Math.max(stop + 1, 3)).reduce((a, b) => a + b, 0);
  let start = 0;
  return times.map((t, i) => {
    if (i > stop) return { value: "not run", start: 0, width: 0 };
    const width = i === stop && m.offline ? 0 : Math.max(0.008, t / total);
    const span = { value: i === stop ? word : `${Math.round(t)} ms`, start, width };
    start += t / total;
    return span;
  });
}

function orders(m: Model): Row[] {
  return m.orders
    .map(({ n, state, ms }): Row => {
      const tone = state === "confirmed" ? "good" : state.includes("refused") ? "bad" : "wait";
      const value = state === "confirmed" ? `confirmed  ${ms} ms` : state;
      return { label: `order #${n}`, value, tone };
    })
    .reverse();
}

function checks(m: Model): Row[] {
  const viewer = m.role === "viewer";
  const bad = !viewer && m.now < m.badUntil;
  const limited = m.now < m.limitedUntil;
  return [
    { label: "POST /v1/orders", value: `as ${m.role}` },
    {
      label: "1  rate limit",
      value: limited ? "10 pass, 4 get 429" : "pass",
      tone: limited ? "bad" : "good",
    },
    { label: "2  role", value: viewer ? "403 refused" : "pass", tone: viewer ? "bad" : "good" },
    viewer
      ? { label: "3  schema", value: "not run" }
      : {
          label: "3  schema",
          value: bad ? "422 qty: expected number" : "pass",
          tone: bad ? "bad" : "good",
        },
    viewer || bad
      ? { label: "handler", value: "not run" }
      : { label: "handler", value: "201 created", tone: "good" },
  ];
}

function pods(m: Model): Row[] {
  const on = m.pods.flatMap((p, i) => (p.on ? [{ ...p, up: m.up(i) }] : []));
  const busy = Math.min(100, Math.round(m.util * 100));
  const rows = on.slice(0, on.length > 5 ? 4 : 5).map(({ id, ver, up }): Row => {
    const label = `${id}  v1.4.${ver}`;
    if (!up) return { label, value: "ContainerCreating", tone: "wait" };
    return { label, value: `Running  ${busy}% busy`, tone: m.util > 0.85 ? "bad" : "good" };
  });
  if (on.length > 5)
    rows.push({ label: `+${on.length - 4} more`, value: `${m.live().length} ready` });
  return rows;
}

function plan(m: Model): Row[] {
  return m.indexed
    ? [
        { label: "EXPLAIN ANALYZE", value: "" },
        { label: "Index Scan using orders_user_idx", value: "" },
        { label: "  index cond", value: "user_id = 42" },
        { label: "  rows read", value: "12", tone: "good" },
        { label: "  execution time", value: "3 ms", tone: "good" },
      ]
    : [
        { label: "EXPLAIN ANALYZE", value: "" },
        { label: "Seq Scan on orders", value: "" },
        { label: "  filter", value: "user_id = 42" },
        { label: "  rows removed by filter", value: "999,988", tone: "bad" },
        { label: "  execution time", value: "412 ms", tone: "bad" },
      ];
}

/** The live rows under each tab's status line. The overview has the trace there instead. */
export const readout = (m: Model, tab: number): Row[] =>
  [() => [], orders, checks, pods, plan][tab](m);

/** Where a request is right now, in words. */
export function stage(q: Trip): string {
  const { req } = q;
  if (req?.status) return `${req.status} · ${roundTrip(req)} ms`;
  if (q.t >= q.turn) return q.reach === "cache" ? "answered by Redis" : "on its way back";
  if (req?.pod) {
    if (q.reach === "busy") return "waiting for a worker";
    if (q.reach === "cache") return "asking Redis";
    return q.reach === "scan" ? "reading every row" : "asking Postgres";
  }
  const next = q.events[0];
  if (next?.kind === "pod") return "passed the checks";
  return next && "ring" in next
    ? ["sent", "checking the role", "checking the body"][next.ring]
    : "sent";
}

/** What a mouse tooltip says about a part: its name, and what a click does. */
export function describe(m: Model, h: Hit): [name: string, hint: string] {
  if (h.kind === "pod") return m.up(h.i) ? [m.pods[h.i].id, "click to kill it"] : ["starting", ""];
  if (h.kind === "slot") return ["empty slot", "click to add a pod"];
  if (h.kind === "row") return [`row ${rowNumber(h.x, h.z)}`, "click to look it up"];
  if (h.kind === "ui") return ["web app", pressHint(press(m, h))];
  if (h.trip?.req)
    return [`${h.trip.req.method} ${h.trip.req.path}`, `${stage(h.trip)}, click to open it`];
  if (h.kind === "phone") return ["mobile app", pressHint(press(m, h))];
  const rings: [string, string][] = [
    ["rate limit", "click to flood it"],
    [`role: ${m.role}`, "click to switch"],
    ["schema", "click to send a bad payload"],
  ];
  return rings[h.i];
}
