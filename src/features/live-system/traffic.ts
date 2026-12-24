import type { Line, Pair, Query, Req, Span, Tone } from "./log";
import { LIST_SHARE, load, type Model, type Order, queryMs, ROWS, WRITE_SHARE } from "./model";

/**
 * The requests behind the dots: which ones the two apps send, what each layer answers, and what
 * the log and the detail view say about them. Pure, like the model.
 */

type Rnd = () => number;
interface Route {
  method: "GET" | "POST";
  path: (rnd: Rnd) => string;
  query: Query;
  /** share of the traffic */
  share: number;
  /** share of it that Redis answers */
  hits?: number;
}

const NEW: Route = {
  method: "POST",
  path: () => "/v1/orders",
  query: "insert",
  share: WRITE_SHARE,
};
const ROUTES: Route[] = [
  { method: "GET", path: () => "/v1/orders?limit=20", query: "list", share: LIST_SHARE },
  { method: "GET", path: () => "/v1/products", query: "products", share: 0.25, hits: 0.8 },
  {
    method: "GET",
    path: (rnd) => `/v1/orders/${900 + Math.floor(rnd() * 130)}`,
    query: "order",
    share: 0.12,
  },
  { method: "GET", path: () => "/v1/me", query: "me", share: 0.08 },
  NEW,
];

const pick = <T>(list: readonly T[], rnd: Rnd) => list[Math.floor(rnd() * list.length)];
const letters = (n: number, from: string, rnd: Rnd) =>
  Array.from({ length: n }, () => pick([...from], rnd)).join("");
const hex = (n: number, rnd: Rnd) => letters(n, "0123456789abcdef", rnd);
const GOODS = ["beans-1kg", "filter-v60", "mug-350", "kettle-1l"];

interface Wanted {
  screen: number;
  own?: boolean;
  /** left out, it is a random part of the traffic */
  query?: Query;
  /** the order to read; left out, any */
  order?: number;
  /** a body the schema refuses */
  bad?: boolean;
}

/** What one of the apps sends next. */
export function newRequest(
  { screen, own = false, query, order, bad = false }: Wanted,
  rnd: Rnd,
): Req {
  let at = rnd();
  const wanted = (r: Route) => {
    at -= r.share;
    return query ? r.query === query : at < 0;
  };
  const route = ROUTES.find(wanted) ?? ROUTES[0];
  const post = route === NEW;
  const qty = 1 + Math.floor(rnd() * 3);
  return {
    id: hex(12, rnd),
    method: route.method,
    path: order ? `/v1/orders/${order}` : route.path(rnd),
    screen,
    own,
    key: post ? `${hex(8, rnd)}-${hex(4, rnd)}` : null,
    body: post
      ? `{ "items": [{ "sku": "${pick(GOODS, rnd)}", "qty": ${bad ? '"two"' : qty} }] }`
      : null,
    attempt: 1,
    query: route.query,
    cached: rnd() < (route.hits ?? 0),
    pod: null,
    lost: [],
    status: 0,
    ms: 0,
    spans: [],
    response: null,
    held: false,
  };
}

/** The same request sent again: a new id, but the key and the body stay. */
export const again = (req: Req, rnd: Rnd): Req => ({
  ...req,
  id: hex(12, rnd),
  attempt: req.attempt + 1,
  pod: null,
  lost: [],
  status: 0,
  ms: 0,
  spans: [],
  response: null,
  held: false,
});

/** True when this request makes Postgres read the whole table. */
export const scans = (m: Model, req: Req) => req.query === "list" && !m.indexed;

const STATUS: Record<number, string> = {
  200: "OK",
  201: "Created",
  403: "Forbidden",
  422: "Unprocessable Content",
  429: "Too Many Requests",
  503: "Service Unavailable",
};
/** What it gets when nothing goes wrong. */
export const success = (req: Req) => (req.method === "POST" ? 201 : 200);
/** What each ring answers when it refuses. */
export const REFUSALS = [429, 403, 422];
const LIMIT = 10;

function answerText(m: Model, req: Req, status: number, n: number) {
  if (status === 429) return `{ "code": "rate_limited", "limit": ${LIMIT}, "window": "1s" }`;
  if (status === 403)
    return `{ "code": "forbidden", "role": "${m.role}", "needs": "orders:write" }`;
  if (status === 422)
    return '{ "code": "validation_error", "errors": [{ "path": "items.0.qty", "message": "Expected number, received string" }] }';
  if (status === 503) return '{ "code": "overloaded", "message": "No free worker" }';
  if (req.query === "insert") return `{ "id": ${n}, "status": "confirmed", "total": "38.00" }`;
  if (req.query === "order") {
    const id = Number(req.path.split("/").at(-1));
    const rest = m.orders.some((o) => o.n === id)
      ? '"status": "confirmed", "total": "38.00"'
      : '"status": "shipped", "total": "24.50"';
    return `{ "id": ${id}, ${rest} }`;
  }
  if (req.query === "me") return `{ "id": 42, "role": "${m.role}" }`;
  if (req.query === "products") return '{ "items": [ … 24 products ] }';
  return '{ "items": [ … 20 orders ], "next": "eyJpZCI6OTgwfQ" }';
}

const SQL: Record<Query, [text: string, plan: string]> = {
  list: [
    "SELECT id, status, total FROM orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20",
    "Index Scan using orders_user_idx on orders  (rows=20)",
  ],
  order: ["SELECT * FROM orders WHERE id = $1", "Index Scan using orders_pkey on orders  (rows=1)"],
  me: [
    "SELECT id, role FROM users WHERE id = $1",
    "Index Scan using users_pkey on users  (rows=1)",
  ],
  products: [
    "SELECT id, name, price FROM products WHERE active ORDER BY name",
    "Index Scan using products_active_idx on products  (rows=24)",
  ],
  insert: [
    "INSERT INTO orders (user_id, total, idempotency_key) VALUES ($1, $2, $3) ON CONFLICT (idempotency_key) DO NOTHING",
    "Insert on orders  (rows=1)",
  ],
};
const SCAN = `Seq Scan on orders  (rows removed by filter: ${(ROWS - 20).toLocaleString("en")})`;

/** The time a request waits for a free worker, on average, at the load of this moment. */
const waiting = (m: Model) =>
  Math.max(0, m.p95 - load(0, Math.max(1, m.live().length), m.indexed).p95) / 3;

/**
 * The server answers: fills in status, times and body, and writes the access-log line. `n` is
 * the number of the order, for a request that makes one.
 */
function answer(m: Model, req: Req, status: number, n: number, rnd: Rnd) {
  const scan = status < 300 && scans(m, req);
  const spans: Span[] = [
    { name: "network", ms: 22 + rnd() * 16 },
    { name: "gateway", ms: 0.6 + rnd() },
  ];
  if (status !== 429) spans.push({ name: "role check", ms: 0.4 + rnd() * 0.6 });
  if (status !== 429 && status !== 403) spans.push({ name: "schema", ms: 0.3 + rnd() * 0.5 });
  const wait = waiting(m) * (0.4 + rnd());
  if ((status < 300 || status === 503) && wait > 1) spans.push({ name: "queue", ms: wait });
  if (status < 300) {
    spans.push({ name: "handler", ms: 5 + rnd() * 5 });
    spans.push(
      req.cached
        ? { name: "redis", ms: 0.4 + rnd() * 0.6 }
        : { name: "postgres", ms: queryMs(!scan) * (scan ? 0.95 + rnd() * 0.12 : 0.5 + rnd()) },
    );
  }
  const total = spans.reduce((sum, s) => sum + s.ms, 0);
  Object.assign(req, {
    status,
    spans,
    held: false,
    ms: Math.max(1, Math.round(total - spans[0].ms)),
    response: answerText(m, req, status, n),
  });
  const extra = [
    req.cached && status < 300 ? "cache=HIT" : "",
    req.attempt > 1 ? `retry=${req.attempt - 1}` : "",
  ];
  m.log({
    source: "api",
    who: req.pod ?? "gateway",
    text: [req.method, req.path, ...extra].filter(Boolean).join(" "),
    status,
    ms: req.ms,
    tone: status < 300 ? "ok" : "bad",
    req,
  });
  if (scan) slowQuery(m, spans.at(-1)?.ms ?? 0, req);
}
/** What the app measured: the server's time and the way there and back. */
export const roundTrip = (req: Req) => Math.round(req.spans.reduce((sum, s) => sum + s.ms, 0));

function slowQuery(m: Model, ms: number, req: Req) {
  const [sql] = SQL.list;
  m.log({
    source: "db",
    who: "postgres",
    text: `LOG duration: ${ms.toFixed(1)} ms  ${sql}`,
    tone: "warn",
    facts: [
      ["duration", `${ms.toFixed(1)} ms`],
      ["logged because", "it took longer than 200 ms"],
      ["x-request-id", req.id],
    ],
    code: [
      ["statement", sql],
      ["plan", SCAN],
    ],
  });
}

/** The visitor looked up one row by hand. */
export function lookupLine(m: Model, row: string) {
  const ms = queryMs(m.indexed);
  const sql = `SELECT * FROM orders WHERE user_id = ${row.replaceAll(",", "")}`;
  m.log({
    source: "db",
    who: "postgres",
    text: `LOG duration: ${ms}.0 ms  ${sql}`,
    tone: m.indexed ? "ok" : "warn",
    facts: [["duration", `${ms}.0 ms`]],
    code: [
      ["statement", sql],
      ["plan", m.indexed ? SQL.list[1].replace("rows=20", "rows=1") : SCAN],
    ],
  });
}

/** The app could not send it and keeps it. */
export function heldLine(m: Model, req: Req) {
  req.held = true;
  m.log({
    source: "app",
    who: APPS[req.screen],
    text: `${req.method} ${req.path} ${NO_NETWORK[req.screen]}, saved to the outbox`,
    tone: "warn",
    req,
  });
}

/** The app could not ask, so it shows what it saved the last time. */
export function savedLine(m: Model, req: Req) {
  m.log({
    source: "app",
    who: APPS[req.screen],
    text: `${req.method} ${req.path} ${NO_NETWORK[req.screen]}, showing the saved copy`,
    tone: "warn",
  });
}

const REFUSED: Record<number, Order["state"]> = { 403: "403 refused", 422: "422 refused" };

/**
 * The answer reaches the app: it fills in the request, writes the log, moves the visitor's order
 * on, and plans a retry where a real app would. A 429 waits as long as the server asked; an order
 * that got a 503 backs off and keeps its key, so it is never created twice. What the visitor only
 * wanted to read is given up after three tries.
 */
export function settle(m: Model, req: Req, order: Order | null, status: number, rnd: Rnd) {
  const made = status === 201 && !order ? m.number() : (order?.n ?? 0);
  answer(m, req, status, made, rnd);
  let wait = 0;
  if (status === 429) wait = RETRY_AFTER;
  else if (status === 503 && (order || (req.own && req.attempt < 3)))
    wait = Math.min(4, 2 ** (req.attempt - 1));
  if (order) {
    order.state = wait ? "trying again" : (REFUSED[status] ?? "confirmed");
    order.ms = roundTrip(req);
  }
  if (!wait) return;
  m.log({
    source: "app",
    who: APPS[req.screen],
    text: `${req.method} ${req.path} got ${status}, sending it again in ${wait} s`,
    tone: "warn",
    req,
  });
  m.retries.push({ at: m.now + wait, req: again(req, rnd), order });
}
/** Its pod is gone, so the gateway sends it to another one. */
export function movedLine(m: Model, req: Req, to: string) {
  if (req.pod) req.lost.push(req.pod);
  req.pod = to;
  m.log({
    source: "api",
    who: "gateway",
    text: `${req.method} ${req.path} upstream closed, sent again to ${short(to)}`,
    tone: "warn",
    req,
  });
}

/** Seconds in the retry-after header of a 429. */
export const RETRY_AFTER = 1;
export const APPS = ["phone app", "web app"];
/** What React Native and Chrome say without a network. */
const NO_NETWORK = ["Network request failed", "net::ERR_INTERNET_DISCONNECTED"];
/** api-7d9f6c8b5-zbk97 as api-…-zbk97: the end is what tells pods apart. */
export const short = (pod: string) => pod.replace(/^(api-)\w+(-\w+)$/, "$1…$2");

export interface Details {
  title: string;
  /** beside the title: the status, or the source */
  state: string;
  tone: Tone | undefined;
  facts: Pair[];
  spans: Span[];
  code: Pair[];
}

/** Everything known about a request; it grows while the request is on its way. */
export function requestDetails(req: Req): Details {
  const { status, spans } = req;
  const on = (when: unknown, name: string, value: string): Pair[] => (when ? [[name, value]] : []);
  const db = status > 0 && status < 300 && !req.cached;
  const slow = db && (spans.at(-1)?.ms ?? 0) > 200;
  return {
    title: `${req.method} ${req.path}`,
    state: status
      ? `${status} ${STATUS[status]}`
      : req.held
        ? "waiting for the network"
        : "in flight",
    tone: !status ? "warn" : status < 300 ? "ok" : "bad",
    facts: [
      ...on(status, "time", `${req.ms} ms on the server, ${roundTrip(req)} ms for the app`),
      ["sent by", APPS[req.screen] + (req.own ? ", by you" : "")],
      ...on(req.pod, "served by", req.pod ?? ""),
      ...on(req.lost.length, "moved from", `${req.lost.join(", ")} (killed)`),
      ["x-request-id", req.id],
      ...on(req.key, "idempotency-key", req.key ?? ""),
      ...on(req.attempt > 1, "attempt", `${req.attempt}${req.key ? ", with the same key" : ""}`),
      ...on(status === 429, "retry-after", String(RETRY_AFTER)),
      ...on(
        req.query === "products" && status && status < 300,
        "x-cache",
        req.cached ? "HIT" : "MISS",
      ),
    ],
    spans,
    code: [
      ...on(req.body, "request body", req.body ?? ""),
      ...on(db, "query", `${SQL[req.query][0]}\n→ ${slow ? SCAN : SQL[req.query][1]}`),
      ...on(req.response, "response", req.response ?? ""),
    ],
  };
}

export function lineDetails(line: Line): Details {
  if (line.req) return requestDetails(line.req);
  return {
    title: line.code ? line.text.split("  ")[0] : line.text,
    state: line.who,
    tone: line.tone,
    facts: [["time", line.time], ...(line.facts ?? [])],
    spans: [],
    code: line.code ?? [],
  };
}
