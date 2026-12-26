import { rowNumber } from "./geometry";
import type { Hit } from "./hit";
import type { Req } from "./log";
import type { Model } from "./model";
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
/** What the app needs to draw the answer, ms. */
const PAINT = 8;

/** One step of the trace: its name and text, and its bar as shares of the whole. */
export interface Span {
  name: string;
  value: string;
  start: number;
  width: number;
}

/** The trace of one answered request: the same times its log line and its details show. */
export function trace(m: Model, req: Req | null): Span[] {
  const of = (...names: string[]) =>
    (req?.spans ?? []).reduce((sum, s) => sum + (names.includes(s.name) ? s.ms : 0), 0);
  const cached = !!req?.cached;
  const times: [name: string, ms: number][] = [
    ["screen", req ? PAINT : 0],
    ["network", of("network")],
    ["checks", of("gateway", "role check", "schema")],
    // under load the wait for a free worker is the longer part
    [of("queue") > of("handler") ? "queue" : "handler", of("queue", "handler")],
    [cached ? "redis" : "sql", of("redis", "postgres")],
  ];
  const total = times.reduce((sum, [, ms]) => sum + ms, 0);
  let start = 0;
  return times.map(([name, ms], i) => {
    if (m.offline) return { name, value: ["8 ms", "offline"][i] ?? "not run", start: 0, width: 0 };
    if (!ms) return { name, value: req ? "not run" : "–", start: 0, width: 0 };
    const span = {
      name,
      value: `${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms`,
      start,
      width: Math.max(0.008, ms / total),
    };
    start += ms / total;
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
  // the times of the newest order that got this far
  const took = (name: string) => {
    const ms = m.write?.spans.find((s) => s.name === name)?.ms;
    return ms ? `  ${ms.toFixed(1)} ms` : "";
  };
  return [
    { label: "POST /v1/orders", value: `as ${m.role}` },
    {
      label: "1  rate limit",
      value: limited ? "10 pass, 4 get 429" : `pass${took("gateway")}`,
      tone: limited ? "bad" : "good",
    },
    {
      label: "2  role",
      value: viewer ? "403 refused" : `pass${took("role check")}`,
      tone: viewer ? "bad" : "good",
    },
    viewer
      ? { label: "3  schema", value: "not run" }
      : {
          label: "3  schema",
          value: bad ? "422 qty: expected number" : `pass${took("schema")}`,
          tone: bad ? "bad" : "good",
        },
    viewer || bad
      ? { label: "handler", value: "not run" }
      : { label: "handler", value: `201 created${took("handler")}`, tone: "good" },
  ];
}

function pods(m: Model): Row[] {
  const on = m.pods.flatMap((p, i) => (p.on ? [{ ...p, i, up: m.up(i) }] : []));
  const mean = m.seen.rps / Math.max(1, m.live().length);
  const rows = on.slice(0, on.length > 5 ? 4 : 5).map(({ id, ver, up, i }): Row => {
    const label = `${id}  v1.4.${ver}`;
    if (!up) return { label, value: "ContainerCreating", tone: "wait" };
    const rps = m.seen.pods[i] ?? 0;
    const busy = Math.min(100, Math.round(m.util * 100 * (mean ? rps / mean : 1)));
    return {
      label,
      value: `${Math.round(rps).toLocaleString("en")} req/s  ${busy}% busy`,
      tone: m.util > 0.85 ? "bad" : "good",
    };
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
        { label: "  rows read", value: "20", tone: "good" },
        { label: "  execution time", value: `${m.listMs.toFixed(1)} ms`, tone: "good" },
      ]
    : [
        { label: "EXPLAIN ANALYZE", value: "" },
        { label: "Seq Scan on orders", value: "" },
        m.building
          ? { label: "CREATE INDEX CONCURRENTLY", value: "building", tone: "wait" }
          : { label: "  filter", value: "user_id = 42" },
        { label: "  rows removed by filter", value: "999,980", tone: "bad" },
        { label: "  execution time", value: `${m.listMs.toFixed(1)} ms`, tone: "bad" },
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
