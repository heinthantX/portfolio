import type { Role } from "./model";

/** What a control does. */
export type Action =
  | "order"
  | "offline"
  | Role
  | "bad"
  | "flood"
  | "kill"
  | "spike"
  | "ship"
  | "index"
  | "lookup";

/** A status line: a bold lead and the rest. `{Tap}` reads "Click" with a mouse, "Tap" on touch. */
export interface Line {
  lead?: string;
  text: string;
}

export interface View {
  tab: string;
  title: string;
  text: string;
  points: string[];
  actions: Action[];
  status: string;
}

/** One tab per layer, after the overview. */
export const VIEWS: View[] = [
  {
    tab: "System",
    title: "One request, every layer.",
    text: "A simulation of the systems I build. Watch an order fall through it, or break a part.",
    points: [
      "Screens, API, cluster and database, in the order a request meets them",
      "The numbers come from a queueing model, so they react to what you do",
    ],
    actions: ["kill", "index", "spike", "offline"],
    status: "Everything here reacts. {Tap} any part of it.",
  },
  {
    tab: "Interface",
    title: "It answers before the server does.",
    text: "React, Next.js and React Native screens that stay fast and keep working without a network.",
    points: [
      "Design-system components with keyboard and screen-reader support",
      "Next.js sites tuned for Core Web Vitals and SEO",
      "Offline-first apps that sync on reconnect",
    ],
    actions: ["order", "offline"],
    status: "{Tap} any part of the two apps: a product, an order, the menu.",
  },
  {
    tab: "API",
    title: "Three checks before any code runs.",
    text: "NestJS and Go services with typed contracts: rate limit, role, then schema.",
    points: [
      "Contracts shared with the client, over REST or GraphQL",
      "Access control at one boundary, not per screen",
      "Realtime updates with backpressure and retries",
    ],
    actions: ["viewer", "editor", "admin", "bad", "flood"],
    status: "Each ring is one check. {Tap} a ring to test it.",
  },
  {
    tab: "Cluster",
    title: "Pods die. Orders don't.",
    text: "Docker and Kubernetes on Azure and DigitalOcean, managed with Terraform.",
    points: [
      "Health checks, rollbacks and autoscaling",
      "GitHub Actions pipelines that lint, test and ship each merge",
      "Prometheus metrics, load tests with k6 and Locust",
    ],
    actions: ["kill", "spike", "ship"],
    status: "{Tap} a cube to kill that pod, or an empty slot to add one.",
  },
  {
    tab: "Data",
    title: "Three hops, not a million reads.",
    text: "SQL or NoSQL, picked per job, with schemas that stay correct as the data grows.",
    points: [
      "Postgres and MySQL for relational data, MongoDB for documents",
      "Zero-downtime migrations: expand, backfill, contract",
      "Redis caches and queues with explicit invalidation",
    ],
    actions: ["lookup", "index", "spike"],
    status: "The dots stand for 1,000,000 rows. {Tap} one to look it up.",
  },
];

/** Button text; toggles also have the text to turn them back. */
export const ACTION_TEXT: Record<Action, [off: string, on?: string]> = {
  order: ["Place an order"],
  offline: ["Go offline", "Reconnect"],
  viewer: ["Viewer"],
  editor: ["Editor"],
  admin: ["Admin"],
  bad: ["Send a bad payload"],
  flood: ["Send 14 at once"],
  kill: ["Kill a pod"],
  spike: ["Spike traffic", "Calm traffic"],
  ship: ["Ship a version"],
  index: ["Drop the index", "Restore the index"],
  lookup: ["Look up a row"],
};

/** The names beside the layers: the tab each opens, and where its end sits (x, height over it). */
export const LAYER_LABELS = [
  { text: "Interface", tab: 1, x: -3.1, lift: 1.5 },
  { text: "API Gateway", tab: 2, x: -2.75, lift: 0.5 },
  { text: "Cluster", tab: 3, x: -2.9, lift: 0.3 },
  { text: "Data", tab: 4, x: -4.4, lift: 0.3 },
];

/** The tour: seconds on each tab, and what it does there and when. */
export const TOUR: { tab: number; seconds: number; steps: [at: number, action: Action][] }[] = [
  { tab: 0, seconds: 5, steps: [] },
  {
    tab: 1,
    seconds: 8,
    steps: [
      [1.2, "order"],
      [2.6, "offline"],
      [3.6, "order"],
      [5.6, "offline"],
    ],
  },
  {
    tab: 2,
    seconds: 7.5,
    steps: [
      [1.4, "viewer"],
      [4.6, "editor"],
    ],
  },
  {
    tab: 3,
    seconds: 8.5,
    steps: [
      [1.4, "kill"],
      [4.4, "ship"],
    ],
  },
  {
    tab: 4,
    seconds: 9.5,
    steps: [
      [1.6, "index"],
      [6.6, "index"],
    ],
  },
];
