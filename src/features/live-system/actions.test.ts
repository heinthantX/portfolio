import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { createActions } from "./actions";
import { buildParticles } from "./geometry";
import { createModel } from "./model";
import { readout, trace } from "./readout";
import { createScene } from "./scene";
import { ACTION_TEXT, type Action, type Line, TOUR, VIEWS } from "./views";

function setup({ small = false, reduced = false } = {}) {
  const rnd = mulberry32(11);
  const m = createModel(rnd);
  const v = createScene(m, rnd, { small, reduced });
  const said: Line[] = [];
  const p = buildParticles(2000, rnd);
  const actions = createActions(m, v, p, rnd, (line) => said.push(line));
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      m.step(1 / 60);
      actions.tick(1 / 60);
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
    const at = { i: 0, x: 0, y: 4, z: 0 };
    actions.hit({ kind: "ui", ...at });
    expect(sent()).toBe(1);
    actions.hit({ kind: "phone", ...at });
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

describe("trace", () => {
  it("adds up to the whole request", () => {
    const { m } = setup();
    const spans = trace(m);
    expect(spans.reduce((sum, s) => sum + s.width, 0)).toBeCloseTo(1, 1);
    expect(spans.at(-1)?.value).toBe("3 ms");
  });

  it("stops where the request stops", () => {
    const { m } = setup();
    m.setRole("viewer");
    expect(
      trace(m)
        .map((s) => s.value)
        .slice(2),
    ).toEqual(["403", "not run", "not run"]);
    m.toggleOffline();
    expect(trace(m)[1].value).toBe("offline");
  });
});
