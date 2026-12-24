/** Who wrote a line: the API, Postgres, Kubernetes, or an app on its device. */
export type Source = "api" | "db" | "k8s" | "app";
export type Tone = "ok" | "warn" | "bad";
export type Pair = [name: string, value: string];

/** One part of the time a request took, in ms. */
export interface Span {
  name: string;
  ms: number;
}

/** One drawn request, as the API and the app see it. Filled in while it travels. */
export interface Req {
  /** x-request-id, new for every attempt */
  id: string;
  method: "GET" | "POST";
  path: string;
  /** the screen that sent it: 0 the phone, 1 the web app */
  screen: number;
  own: boolean;
  /** idempotency-key: the same on every attempt, so the server can tell a repeat */
  key: string | null;
  body: string | null;
  attempt: number;
  query: Query;
  /** answered by Redis, so the database never sees it */
  cached: boolean;
  /** the pod that works on it, and the killed ones it was moved away from */
  pod: string | null;
  lost: string[];
  /** 0 while it is on its way */
  status: number;
  /** time on the server, without the network */
  ms: number;
  spans: Span[];
  response: string | null;
  /** still on the device, waiting for the network */
  held: boolean;
}

/** What it asks the database: the list by user, a row by key, the products, or a new order. */
export type Query = "list" | "order" | "me" | "products" | "insert";

export interface Line {
  /** counts every line ever written */
  n: number;
  time: string;
  source: Source;
  who: string;
  text: string;
  tone?: Tone;
  status?: number;
  ms?: number;
  /** what a click on the line opens: the request, or these facts and code */
  req?: Req;
  facts?: Pair[];
  code?: Pair[];
}
export type Note = Omit<Line, "n" | "time">;

/** Lines kept; older ones are gone. */
export const KEEP = 200;

export const FILTERS = [
  ["all", "All"],
  ["bad", "Errors"],
  ["api", "API"],
  ["k8s", "Kubernetes"],
  ["db", "Postgres"],
] as const;
export type Filter = (typeof FILTERS)[number][0];

export const passes = (line: Line, filter: Filter) =>
  filter === "all" || (filter === "bad" ? line.tone === "bad" : line.source === filter);

const two = (n: number, size = 2) => String(n).padStart(size, "0");
/** 14:03:27.418, in the visitor's own time zone. */
export function stamp(at: number) {
  const d = new Date(at);
  const hms = [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => two(n)).join(":");
  return `${hms}.${two(d.getMilliseconds(), 3)}`;
}
