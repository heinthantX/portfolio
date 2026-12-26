import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { createActions } from "./actions";
import type { Camera } from "./camera";
import { buildParticles, PHONE, WEB } from "./geometry";
import { findTrip, type Hit } from "./hit";
import { FILTERS, KEEP, passes, type Req } from "./log";
import { createModel, type Model } from "./model";
import { readout, trace } from "./readout";
import { posAt, type Trip } from "./requests";
import { createScene } from "./scene";
import { requestDetails } from "./traffic";
import { ACTION_TEXT, type Action, type Line, TOUR, VIEWS } from "./views";

function setup({ small = false, reduced = false } = {}) {
  const rnd = mulberry32(11);
  const m = createModel(rnd);
  const v = createScene(m, rnd, { small, reduced });
  Object.assign(v, { flowing: true, flow: 1, open: true });
  const said: Line[] = [];
  const p = buildParticles(2000, rnd);
  const actions = createActions(m, v, p, rnd, (line) => said.push(line));
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      m.step(1 / 60, v.open);
      actions.tick(1 / 60, true);
      v.step(1 / 60);
    }
  };
  run(2);
  return { m, v, said, run, actions, rnd, last: () => m.orders[m.orders.length - 1] };
}

describe("orders", () => {
  it.each([false, true])(
    "are confirmed, then refused for a viewer (reduced motion %s)",
    (reduced) => {
      const { actions, run, last } = setup({ reduced });
      actions.run.order();
      run(5);
      expect(last()).toMatchObject({ state: "confirmed", ms: expect.any(Number) });
      actions.run.viewer();
      actions.run.order();
      run(3);
      expect(last().state).toBe("403 refused");
      actions.run.editor();
      actions.run.bad();
      run(3);
      expect(last().state).toBe("422 refused");
    },
  );

  it("wait in the outbox while offline and all arrive after", () => {
    const { m, actions, run, last } = setup();
    actions.run.offline();
    for (let i = 0; i < 3; i++) actions.run.order();
    expect(last().state).toBe("saved on device");
    expect(new Set(m.outbox.map((q) => q.screen)).size).toBe(2);
    actions.run.offline();
    run(8);
    expect(m.outbox).toHaveLength(0);
    expect(m.orders.map((o) => o.state)).toEqual(Array(5).fill("confirmed"));
  });

  it("leave from the screen the visitor hit, and the button takes turns", () => {
    const { v, actions } = setup();
    const sent = () => v.trips.at(-1)?.screen;
    actions.hit({ kind: "ui", i: 0, ...WEB });
    expect(sent()).toBe(1);
    actions.hit({ kind: "phone", i: 0, ...PHONE });
    expect(sent()).toBe(0);
    actions.run.order();
    expect(sent()).toBe(1);
    actions.run.order();
    expect(sent()).toBe(0);
  });

  it("come from both screens in the background too", () => {
    const { v, run } = setup();
    const seen = new Set<number>();
    for (let i = 0; i < 20; i++) {
      run(0.5);
      for (const q of v.trips) seen.add(q.screen);
    }
    expect([...seen].sort()).toEqual([0, 1]);
  });

  it("survive a killed pod and a full screen", () => {
    const { m, v, actions, run } = setup({ small: true });
    actions.run.spike();
    for (let i = 0; i < 80 && !v.full(); i++) run(0.1);
    expect(v.full()).toBe(true);
    for (let i = 0; i < 4; i++) {
      actions.run.order();
      run(0.5);
      actions.run.kill();
    }
    actions.run.spike();
    run(8);
    expect(m.orders.every((o) => o.state === "confirmed")).toBe(true);
  });
});

describe("kill", () => {
  it("retries what the pod was working on, on another pod", () => {
    const { v, actions, run, said } = setup();
    run(3);
    const open = v.trips.find((q) => q.pod >= 0 && q.t < q.out);
    if (!open) throw new Error("no request in flight");
    const dead = open.pod;
    actions.kill(dead);
    expect(open.pod).not.toBe(dead);
    expect(said.at(-1)?.text).toContain("retried on another pod");
  });

  it("leaves the last pod alone and says so", () => {
    const { m, actions, said } = setup();
    for (let i = 0; i < 5; i++) actions.run.kill();
    expect(m.live()).toHaveLength(1);
    expect(said.at(-1)?.text).toContain("last pod standing");
  });
});

it("a flood lets 10 through and refuses 4", () => {
  const { m, v, actions, run } = setup();
  run(1);
  v.trips.length = 0;
  const seen = new Set<unknown>();
  actions.run.flood();
  for (let t = 0; t < 1.2; t += 1 / 60) {
    run(1 / 60);
    for (const q of v.trips) if (q.refused) seen.add(q);
  }
  expect(seen.size).toBe(4);
  expect(readout(m, 2)[1].value).toBe("10 pass, 4 get 429");
});

it("every control and every tour step answers, in any order, and nothing piles up", () => {
  const { v, m, actions, said, run, rnd } = setup();
  const names = Object.keys(ACTION_TEXT) as Action[];
  for (const view of VIEWS) for (const a of view.actions) expect(names).toContain(a);
  for (const stop of TOUR) for (const [, a] of stop.steps) expect(names).toContain(a);
  for (let i = 0; i < 400; i++) {
    const a = names[Math.floor(rnd() * names.length)];
    const before = said.length;
    actions.aim();
    const goal = actions.goal(a);
    actions.run[a]();
    actions.land(a, goal);
    expect(said.length).toBe(before + 1);
    run(rnd() * 0.5);
    expect(v.trips.length).toBeLessThanOrEqual(80);
    expect(v.sparks.length).toBeLessThanOrEqual(700);
    for (let tab = 1; tab < 5; tab++) expect(readout(m, tab).length).toBeLessThanOrEqual(5);
  }
});

describe("the log", () => {
  const api = (m: Model, req?: Partial<Req>) =>
    m.logs.filter((l) => l.source === "api" && l.status && matches(l.req, req));
  const matches = (req: Req | undefined, want: Partial<Req> = {}) =>
    Object.entries(want).every(([k, value]) => req?.[k as keyof Req] === value);

  it("has one line for every request that was answered", () => {
    const { m, v, run } = setup();
    const seen = new Set<Req>();
    for (let i = 0; i < 600; i++) {
      run(1 / 60);
      for (const q of v.trips) if (q.req?.status) seen.add(q.req);
    }
    expect(seen.size).toBeGreaterThan(10);
    for (const req of seen) expect(m.logs.filter((l) => l.req === req)).toHaveLength(1);
  });

  it("keeps the last lines only, whatever the traffic", () => {
    const { m, run, actions } = setup();
    actions.run.spike();
    run(40);
    expect(m.logs).toHaveLength(KEEP);
    expect(m.logs.at(-1)?.n).toBe((m.logs[0]?.n ?? 0) + KEEP - 1);
  });

  it("a cache hit never reaches the database", () => {
    const { m, v, run } = setup();
    const events = new Set<string>();
    for (let i = 0; i < 1200; i++) {
      run(1 / 60);
      for (const q of v.trips) if (q.req?.cached) for (const e of q.events) events.add(e.kind);
    }
    expect([...events].sort()).toEqual(["answer", "done", "pod", "ring"]);
    const [line] = api(m, { cached: true });
    expect(line.text).toContain("cache=HIT");
    expect(requestDetails(line.req as Req).spans.at(-1)?.name).toBe("redis");
  });

  it("without the index only the queries that need it get slow, and Postgres logs them", () => {
    const { m, run, actions } = setup();
    actions.run.index();
    run(3);
    const from = m.logs.at(-1)?.n ?? 0;
    run(20);
    const later = api(m).filter((l) => l.n > from);
    const slow = later.filter((l) => (l.ms ?? 0) > 200);
    expect(slow.length).toBeGreaterThan(2);
    expect(slow.length).toBeLessThan(later.length);
    for (const l of later) expect((l.ms ?? 0) > 200).toBe(l.req?.query === "list");
    const db = m.logs.filter((l) => l.n > from && l.source === "db");
    expect(db).toHaveLength(slow.length);
    expect(db[0].text).toMatch(/^LOG duration: 4\d\d\.\d ms/);
  });

  it("a 422 names the field, and a 403 the role it needs", () => {
    const { m, run, actions } = setup();
    actions.run.bad();
    run(3);
    const bad = api(m, { status: 422 })[0].req as Req;
    expect(bad.body).toContain('"qty": "two"');
    expect(bad.response).toContain('"path": "items.0.qty"');
    actions.run.viewer();
    actions.run.order();
    run(3);
    expect(api(m, { status: 403, own: true })[0].req?.response).toContain("orders:write");
  });

  it("a 429 says when to come back, and the app does so once, with the same key", () => {
    const { m, run, actions } = setup();
    actions.run.flood();
    run(8);
    const refused = api(m, { status: 429 });
    expect(refused).toHaveLength(4);
    for (const { req } of refused) {
      expect(requestDetails(req as Req).facts).toContainEqual(["retry-after", "1"]);
      const second = api(m, { attempt: 2, key: req?.key, path: req?.path }).filter(
        (l) => l.req?.body === req?.body,
      );
      expect(second.length).toBeGreaterThan(0);
      if (req?.key) expect(second.map((l) => l.status)).toEqual([201]);
    }
    expect(m.retries).toHaveLength(0);
  });

  it("an order made offline is created once, with the key it got on the device", () => {
    const { m, run, actions } = setup();
    actions.run.offline();
    actions.run.order();
    const { req } = m.outbox.at(-1) ?? {};
    expect(req?.held).toBe(true);
    expect(m.logs.some((l) => l.source === "app" && l.req === req)).toBe(true);
    actions.run.offline();
    run(8);
    expect(req?.held).toBe(false);
    expect(api(m, { key: req?.key }).map((l) => l.status)).toEqual([201]);
  });

  it("an order that finds no free worker is tried again until it is confirmed, once", () => {
    const { m, run, actions, last } = setup();
    actions.run.index();
    actions.run.spike();
    run(12);
    expect(m.overload).toBeGreaterThan(20);
    for (let i = 0; i < 3; i++) actions.run.order();
    run(1);
    actions.run.index();
    actions.run.spike();
    run(14);
    expect(last().state).toBe("confirmed");
    const made = new Map<string, number>();
    for (const l of api(m, { status: 201 })) {
      const key = l.req?.key ?? "";
      made.set(key, (made.get(key) ?? 0) + 1);
    }
    expect([...made.values()].every((n) => n === 1)).toBe(true);
  });

  it("a killed pod writes nothing any more, and its requests say where they went", () => {
    const { m, v, run, actions } = setup();
    let open: Trip | undefined;
    for (let i = 0; i < 600 && !open; i++) {
      run(1 / 60);
      open = v.trips.find((q) => q.req?.pod && q.t < q.out);
    }
    const req = open?.req as Req;
    const dead = req.pod as string;
    actions.kill(open?.pod ?? 0);
    const from = m.logs.find((l) => l.text.startsWith("Killing") && l.who.endsWith(dead))?.n ?? 0;
    expect(from).toBeGreaterThan(0);
    run(6);
    expect(m.logs.filter((l) => l.n > from && l.source === "api" && l.who === dead)).toEqual([]);
    expect(req.status).toBeLessThan(300);
    expect(req.pod).not.toBe(dead);
    expect(requestDetails(req).facts).toContainEqual(["moved from", `${dead} (killed)`]);
    const events = m.logs.filter((l) => l.n >= from && l.source === "k8s").map((l) => l.text);
    expect(events.map((text) => text.split("  ")[0])).toEqual([
      "Killing",
      "SuccessfulCreate",
      "Scheduled",
      "Pulled",
      "Started",
      "Ready",
    ]);
  });

  it("filters by source, and by what went wrong", () => {
    const { m, run, actions } = setup();
    actions.run.bad();
    actions.run.kill();
    run(4);
    for (const [id] of FILTERS)
      for (const l of m.logs.filter((line) => passes(line, id)))
        expect([l.source, l.tone, "all"]).toContain(id);
    expect(m.logs.filter((l) => passes(l, "bad")).map((l) => l.status)).toEqual([422]);
  });
});

describe("findTrip", () => {
  const { v, run } = setup();
  while (!v.trips.some((q) => q.req && q.t > 0.4 && q.t < q.end - 0.5)) run(1 / 60);
  const cam = {
    project: (x: number, y: number) => ({ x: x * 100, y: -y * 100, w: 10 }),
  } as unknown as Camera;
  const trip = v.trips.find((q) => q.req && q.t > 0.4 && q.t < q.end - 0.5) as Trip;
  const p = posAt(trip.path, trip.t, { x: 0, y: 0, z: 0 });
  const find = (off: number, over: Hit | null, coarse = false) =>
    findTrip(cam, [trip], p.x * 100 + off, -p.y * 100, over, coarse)?.trip;
  const pod: Hit = { kind: "pod", i: 0, x: 0, y: 0, z: 0 };

  it("finds a dot near the mouse, and further from a finger", () => {
    expect(find(10, null)).toBe(trip);
    expect(find(18, null)).toBeUndefined();
    expect(find(18, null, true)).toBe(trip);
  });
  it("leaves a pod its click, unless the mouse is right on the dot", () => {
    expect(find(4, pod)).toBe(trip);
    expect(find(10, pod)).toBeUndefined();
    expect(find(0, pod, true)).toBeUndefined();
  });
});

describe("trace", () => {
  const answered = () => {
    const s = setup();
    s.run(6);
    const req = s.m.logs.findLast((l) => l.status === 200 && !l.req?.cached)?.req as Req;
    return { ...s, req };
  };

  it("adds up to the whole request, with the times its log line has", () => {
    const { m, req } = answered();
    const spans = trace(m, req);
    expect(spans.reduce((sum, s) => sum + s.width, 0)).toBeCloseTo(1, 1);
    expect(spans.map((s) => s.name)).toEqual(["screen", "network", "checks", "handler", "sql"]);
    const server = req.spans.slice(1).reduce((sum, s) => sum + s.ms, 0);
    expect(Math.round(server)).toBe(req.ms);
  });

  it("stops where the request stops", () => {
    const { m, run, actions } = setup();
    actions.run.viewer();
    actions.run.order();
    run(3);
    const refused = m.logs.findLast((l) => l.status === 403)?.req as Req;
    expect(
      trace(m, refused)
        .map((s) => s.value)
        .slice(3),
    ).toEqual(["not run", "not run"]);
    expect(trace(m, null)[1].value).toBe("–");
    m.toggleOffline();
    expect(trace(m, refused)[1].value).toBe("offline");
  });
});

describe("numbers", () => {
  it("are the ones of the log: every line is counted, and one request in so many has a line", () => {
    const { m, run } = setup();
    run(4);
    const from = m.logs.at(-1)?.n ?? 0;
    let asked = 0;
    for (let i = 0; i < 60; i++) {
      run(0.5);
      m.measure();
      asked += m.seen.rps * 0.5;
      expect(m.seen.p95).toBeGreaterThan(5);
      expect(m.seen.p95).toBeLessThan(60);
      expect(m.seen.failed).toBe(0);
      const pods = m.seen.pods.reduce((a, b) => a + b, 0);
      expect(pods).toBeCloseTo(m.seen.rps, 5);
    }
    const lines = m.logs.filter((l) => l.n > from && l.source === "api" && l.status).length;
    expect((lines * m.oneIn()) / asked).toBeGreaterThan(0.75);
    expect((lines * m.oneIn()) / asked).toBeLessThan(1.25);
  });

  it("show failures when there are any, and nothing while there is no traffic", () => {
    const { m, run, actions } = setup();
    actions.run.viewer();
    run(6);
    m.measure();
    // new orders are 15% of the traffic
    expect(m.seen.failed).toBeGreaterThan(5);
    expect(m.seen.failed).toBeLessThan(30);
    actions.run.offline();
    run(8);
    m.measure();
    expect(m.seen).toMatchObject({ rps: 0, p95: 0, failed: 0 });
  });
});

describe("a system that was just built", () => {
  const built = (options = {}, prepare = (_: ReturnType<typeof setup>) => {}) => {
    const s = setup(options);
    prepare(s);
    s.actions.close();
    s.v.trips.length = 0;
    const from = s.m.logs.at(-1)?.n ?? 0;
    const lines = () => s.m.logs.filter((l) => l.n > from && l.source === "api");
    return { ...s, lines };
  };

  it("sends one order through every layer, and the traffic follows it", () => {
    const { m, v, actions, run, lines } = built();
    run(1);
    expect([v.trips.length, m.rate]).toEqual([0, 0]);
    actions.open();
    expect(v.open).toBe(false);
    expect(v.lead?.req?.path).toBe("/v1/orders");
    while (!v.open) {
      run(0.05);
      if (!v.open) expect(v.trips).toHaveLength(1);
    }
    expect(v.lead?.t).toBeGreaterThan(1);
    run(5);
    expect(v.lead).toBeNull();
    expect(lines()[0].status).toBe(201);
    expect(lines().length).toBeGreaterThan(4);
    m.measure();
    expect(m.seen.rps).toBeGreaterThan(15);
  });

  it.each([
    ["offline", (s: ReturnType<typeof setup>) => s.actions.run.offline()],
    ["with one layer open", (s: ReturnType<typeof setup>) => Object.assign(s.v, { focus: 3 })],
  ])("starts without that order %s", (_, prepare) => {
    const { v, actions } = built({}, prepare);
    actions.open();
    expect([v.open, v.lead]).toEqual([true, null]);
  });

  it("starts at once with reduced motion, and has an answer to show", () => {
    const { v, actions, lines } = built({ reduced: true });
    actions.open();
    expect([v.open, v.lead]).toEqual([true, null]);
    expect(lines()[0].status).toBe(201);
  });

  it("starts the traffic also when the first order is cut short", () => {
    const { v, actions, run } = built();
    actions.open();
    run(0.3);
    v.flowing = false;
    run(1);
    expect([v.open, v.lead]).toEqual([true, null]);
  });
});

it("an app loads its orders again after it placed one", () => {
  const { m, run, actions, last } = setup();
  actions.run.order();
  run(7);
  const at = m.logs.findIndex((l) => l.status === 201 && l.req?.own);
  const { screen } = m.logs[at].req as Req;
  const after = m.logs.slice(at + 1).filter((l) => l.req?.screen === screen && l.status);
  expect(last().state).toBe("confirmed");
  expect(after.some((l) => l.req?.query === "list")).toBe(true);
});

it("a rollout loses no request, and none is served by a pod that is gone", () => {
  const { m, run, actions } = setup();
  for (let k = 0; k < 3; k++) {
    const from = m.logs.at(-1)?.n ?? 0;
    actions.run.ship();
    run(6);
    const lines = m.logs.filter((l) => l.n > from);
    expect(lines.filter((l) => l.source === "api" && l.tone === "bad")).toEqual([]);
    for (const [i, l] of lines.entries()) {
      if (!l.text.startsWith("Killing")) continue;
      const pod = l.who.replace("pod/", "");
      const late = lines.slice(i + 1).filter((q) => q.who === pod);
      // it finishes what it was working on, and gets nothing new
      expect(late.length).toBeLessThanOrEqual(3);
    }
  }
});
