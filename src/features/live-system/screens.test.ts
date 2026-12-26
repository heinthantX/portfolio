import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { createActions } from "./actions";
import { buildParticles, LINES, PHONE, WEB, WEB_X, Y } from "./geometry";
import type { Hit } from "./hit";
import { createModel } from "./model";
import { describe as tooltip } from "./readout";
import { createScene } from "./scene";
import { press } from "./screens";
import type { Line } from "./views";

function setup({ small = false, reduced = false } = {}) {
  const rnd = mulberry32(5);
  const m = createModel(rnd);
  const v = createScene(m, rnd, { small, reduced });
  Object.assign(v, { flowing: true, flow: 1, open: true });
  const said: Line[] = [];
  const actions = createActions(m, v, buildParticles(500, rnd), rnd, (line) => said.push(line));
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      m.step(1 / 60);
      actions.tick(1 / 60, true);
      v.step(1 / 60);
    }
  };
  /** the answered requests the visitor sent, as "status path" */
  const mine = () =>
    m.logs.flatMap(({ req, status }) =>
      req?.own && status ? [`${status} ${req.method} ${req.path}`] : [],
    );
  return { m, v, said, actions, run, mine };
}
const web = (x: number, up: number): Hit => ({ kind: "ui", i: 0, x, y: Y.ui + up, z: 0 });
const phone = (up: number): Hit => ({ kind: "phone", i: 0, x: PHONE.x, y: Y.ui + up, z: 0.7 });
const BAR = web(0, 1.1);
const MENU = web(WEB_X - 1.5, -0.14);
const CARD = web(WEB_X + 0.62, 0.46);
const BUTTON = web(WEB.x, WEB.y - Y.ui);

describe("a press on a screen", () => {
  const { m } = setup();
  it.each([
    ["the web app's bar", BAR, { query: "list" }],
    ["its menu", MENU, { query: "me" }],
    ["its cards", CARD, { query: "products" }],
    ["its first line", web(0, LINES[1].top), { query: "order", order: 1041 }],
    ["its second line", web(0, LINES[1].top - LINES[1].step), { query: "order", order: 1040 }],
    ["its last line", web(WEB_X, -0.82), { query: "order", order: 1038 }],
    ["next to its button", web(WEB_X, -1.2), { query: "order", order: 1038 }],
    ["its button", BUTTON, { query: "insert" }],
    ["the phone's bar", phone(1.05), { query: "list" }],
    ["its picture", phone(0.58), { query: "products" }],
    ["its first line", phone(LINES[0].top), { query: "order", order: 1041 }],
    ["its button", phone(PHONE.y - Y.ui), { query: "insert" }],
  ])("%s", (_, hit, want) => {
    expect(press(m, hit)).toEqual(want);
  });

  it("does what its tooltip says", () => {
    expect(tooltip(m, CARD)).toEqual(["web app", "click to see the products"]);
    expect(tooltip(m, phone(0.06))).toEqual(["mobile app", "click to open order #1041"]);
    expect(tooltip(m, BUTTON)).toEqual(["web app", "click to place an order"]);
  });
});

describe("the request behind it", () => {
  it.each([false, true])("is sent and answered (reduced motion %s)", (reduced) => {
    const { m, actions, run, mine, said } = setup({ reduced });
    const orders = m.orders.length;
    for (const hit of [BAR, MENU, CARD, phone(0.06)]) {
      actions.hit(hit);
      run(5);
    }
    expect(mine()).toEqual([
      "200 GET /v1/orders?limit=20",
      "200 GET /v1/me",
      "200 GET /v1/products",
      "200 GET /v1/orders/1041",
    ]);
    // reading makes no order
    expect(m.orders).toHaveLength(orders);
    expect(new Set(said.map((line) => line.lead)).size).toBe(4);
  });

  it("leaves from the pressed part, and the answer lights it up", () => {
    const { v, actions, run } = setup();
    actions.hit(CARD);
    const trip = v.trips.find((q) => q.own);
    expect(trip?.path[0].slice(0, 3)).toEqual([CARD.x, CARD.y, CARD.z]);
    expect(trip?.path.at(-1)?.slice(0, 3)).toEqual([CARD.x, CARD.y, CARD.z]);
    run((trip?.end ?? 0) + 0.1);
    expect(v.screenWaves.at(-1)).toMatchObject({ x: CARD.x, y: CARD.y });
  });

  it("opens the visitor's own new order from the first line", () => {
    const { m, actions, run, mine } = setup();
    actions.hit(BUTTON);
    run(5);
    const { n } = m.orders[m.orders.length - 1];
    actions.hit(phone(LINES[0].top));
    run(5);
    expect(mine()).toEqual(["201 POST /v1/orders", `200 GET /v1/orders/${n}`]);
    const read = m.logs.find((l) => l.req?.path.endsWith(`/${n}`))?.req;
    expect(read?.response).toContain(`"id": ${n}, "status": "confirmed"`);
  });

  it("lets a viewer read, and refuses only the order", () => {
    const { actions, run, mine } = setup();
    actions.run.viewer();
    for (const hit of [CARD, BAR, BUTTON]) {
      actions.hit(hit);
      run(5);
    }
    expect(mine()).toEqual([
      "200 GET /v1/products",
      "200 GET /v1/orders?limit=20",
      "403 POST /v1/orders",
    ]);
  });

  it("offline shows the saved copy, and only an order waits", () => {
    const { m, actions, said, mine } = setup();
    actions.run.offline();
    actions.hit(CARD);
    expect(m.outbox).toHaveLength(0);
    expect(said.at(-1)?.lead).toBe("You can still read offline.");
    expect(m.logs.at(-1)?.text).toContain("showing the saved copy");
    actions.hit(BUTTON);
    expect(m.outbox).toHaveLength(1);
    expect(mine()).toEqual([]);
  });

  it("without the index only the list is slow", () => {
    const { v, actions, said } = setup();
    actions.run.index();
    actions.hit(BAR);
    expect(v.trips.at(-1)?.reach).toBe("scan");
    expect(said.at(-1)?.lead).toBe("Refreshing your orders, slowly.");
    actions.hit(phone(0.06));
    expect(v.trips.at(-1)?.reach).toBe("row");
  });

  it("tries a read three times when no worker is free, then gives up", () => {
    const { m, actions, run, mine } = setup({ reduced: true });
    actions.run.index();
    actions.run.spike();
    run(2);
    const step = m.step;
    // every worker stays busy
    m.step = (dt) => {
      step(dt);
      m.overload = 100;
    };
    run(0.1);
    actions.hit(MENU);
    run(10);
    expect(mine()).toEqual(Array(3).fill("503 GET /v1/me"));
    expect(m.retries).toHaveLength(0);
  });

  it("is never pushed off a full screen by other traffic", () => {
    const { v, actions, run, mine } = setup({ small: true });
    actions.run.spike();
    for (let i = 0; i < 80 && !v.full(); i++) run(0.1);
    expect(v.full()).toBe(true);
    actions.hit(CARD);
    expect(v.trips.at(-1)?.own).toBe(true);
    run(9);
    expect(mine().at(-1)).toBe("200 GET /v1/products");
  });
});
