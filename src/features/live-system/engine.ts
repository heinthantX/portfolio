import { interceptWheel } from "@/components/site/wheel";
import type { HeroLink } from "@/features/home-stream/store";
import { mulberry32 } from "@/lib/random";
import { createActions } from "./actions";
import { type Box, createCamera, nameSpace, pointScale, shotFor } from "./camera";
import { LINE, MAX_LINES, maxExtras, writeExtras, writeLinks } from "./extras";
import { buildParticles, Y } from "./geometry";
import { findPart, findTrip } from "./hit";
import { pageOf } from "./leave-link";
import { createLogView } from "./log-view";
import { clamp, ease, mix, smooth, type Vec } from "./math";
import { createModel, type Role } from "./model";
import { nameTargets } from "./name";
import { DARK, LIGHT } from "./palette";
import { STRIDE, stepParticles, tossPod } from "./particles";
import { createBuild } from "./pieces";
import { describe, readout, stage as stageOf, trace } from "./readout";
import { createRenderer } from "./renderer";
import { posAt } from "./requests";
import { createScene } from "./scene";
import { createWheelGate, finishAt } from "./stops";
import { type Action, LAYER_LABELS, type Line, TOUR, VIEWS } from "./views";

/** What React renders. Everything that changes many times a second goes straight to the DOM. */
export interface Ui {
  tab: number;
  touring: boolean;
  offline: boolean;
  indexed: boolean;
  spiking: boolean;
  role: Role;
  say: Line;
}
export const FIRST_UI: Ui = {
  tab: 0,
  touring: false,
  offline: false,
  indexed: true,
  spiking: false,
  role: "editor",
  say: { text: VIEWS[0].status },
};

/** A button press: where it happened, or `detail` 0 when it came from the keyboard. */
export interface Press {
  currentTarget: Element;
  clientX: number;
  clientY: number;
  detail: number;
}

export interface EngineOptions {
  /** the hero section; the engine finds its parts by `data-part` */
  root: HTMLElement;
  onUi: (ui: Ui) => void;
  /** scrolls the page smoothly to a place */
  glide: (y: number) => void;
  /** opens another page of this site */
  go: (href: string) => void;
  /** what the stream below the hero reads */
  link: HeroLink;
}

export type Engine = NonNullable<ReturnType<typeof createEngine>>;

/** a phone held upright; on its side it gets the wide layout */
const NARROW = "(max-width: 767px) and (aspect-ratio <= 3/2)";
/** Average frame time (ms) over which the scene drops to half the particles. */
const SLOW = 24;
/** ms a page switch waits at most for the system to come apart, and for the page before it is rebuilt. */
const LEAVE_MAX = 900;
const PAGE_MAX = 4000;

/**
 * Runs the hero: the name in particles, the simulated system it turns into, and everything the
 * visitor can do to both. Null without WebGL. Safe to create again on the same canvas.
 */
export function createEngine({ root, onUi, glide, go, link }: EngineOptions) {
  const part = <T extends HTMLElement = HTMLElement>(name: string) => {
    const el = root.querySelector<T>(`[data-part="${name}"]`);
    if (!el) throw new Error(`live system: no part "${name}"`);
    return el;
  };
  const all = (name: string) => [...root.querySelectorAll<HTMLElement>(`[data-part="${name}"]`)];
  const canvas = root.querySelector("canvas");
  const renderer = canvas && createRenderer(canvas);
  if (!canvas || !renderer) return null;

  const stage = part("stage");
  const h1 = part("name");
  const intro = part("intro");
  const ui = part("ui");
  const panel = part("panel");
  const tip = part("tip");
  const [tipName, tipHint] = tip.children;
  const tag = part("tag");
  const quiet = part("quiet");
  const [tagName, tagState] = tag.children;
  const labels = all("label");
  const bars = all("bar");
  const spans = all("span");
  const texts = new Map<Element, string>();
  const setText = (el: Element, text: string) => {
    if (texts.get(el) === text) return;
    texts.set(el, text);
    el.textContent = text;
  };

  const media = (q: string) => window.matchMedia(q).matches;
  const reduced = media("(prefers-reduced-motion: reduce)");
  const coarse = media("(pointer: coarse)");
  const small = coarse || media(NARROW);

  const rnd = mulberry32(7);
  const m = createModel(rnd, (pod) => {
    v.glow[pod] = 1.6;
    if (!reduced) tossPod(particles, pod, 3, 4, rnd);
  });
  const v = createScene(m, rnd, { small, reduced });
  const particles = buildParticles(small ? 8600 : 19000, rnd);
  const cam = createCamera();
  const build = createBuild(particles.pieces);
  const swarm = { data: new Float32Array(particles.n * STRIDE), n: 0 };
  const extras = { data: new Float32Array(maxExtras(small) * STRIDE), n: 0 };
  const links = { data: new Float32Array(MAX_LINES * LINE), n: 0 };
  let skip = 1;

  const state: Ui = { ...FIRST_UI, touring: !reduced };
  const publish = (change: Partial<Ui> = {}) => {
    Object.assign(state, change, {
      offline: m.offline,
      indexed: m.indexed || m.building > 0,
      spiking: m.spiking(),
      role: m.role,
    });
    onUi({ ...state });
  };
  const actions = createActions(m, v, particles, rnd, (say) => publish({ say }));

  const stop = new AbortController();
  const on = <K extends keyof WindowEventMap>(
    target: EventTarget,
    names: K[],
    fn: (e: WindowEventMap[K]) => void,
    capture = false,
  ) => {
    for (const name of names)
      target.addEventListener(name, fn as EventListener, {
        signal: stop.signal,
        passive: false,
        capture,
      });
  };

  const view = createLogView(m, {
    part,
    openers: root.querySelectorAll<HTMLElement>("[data-open-log]"),
    signal: stop.signal,
    onPick(req) {
      v.picked = req;
      if (!req || !state.touring) return;
      state.touring = false;
      publish();
    },
    onLayout: () => {
      stale = true;
    },
  });

  /* ---------- size ---------- */
  const box: Box = { x: 0, y: 0, w: 1, h: 1, W: 1, H: 1 };
  /** page y of the first stop */
  let top = 0;
  let labelWidths: number[] = [];
  /** stage y the words of a request stay above, so that they never cover the log */
  let floor = 0;
  /** the tab changed, and with it the room the panel leaves */
  let stale = false;

  function layout() {
    const at = stage.getBoundingClientRect();
    const p = panel.getBoundingClientRect();
    top = root.getBoundingClientRect().top + window.scrollY;
    if (media(NARROW)) {
      // stats on top, panel below, the system between them; the overview keeps room for labels
      box.x = state.tab ? 0 : 64;
      box.w = box.W - box.x;
      box.y = 108;
      box.h = Math.max(110, p.top - at.top - 94);
      floor = box.y + box.h;
    } else {
      box.x = p.right - at.left + 24;
      box.w = box.W - box.x - 16;
      box.y = 70;
      const docked = view.height();
      // the console, or the quiet lines, lie under the system
      box.h = box.H - 102 - (docked ? docked + 4 : quiet.offsetHeight / 2);
      floor = box.H - 24 - (docked || quiet.offsetHeight);
    }
    link.centre = (box.x + box.w / 2) / box.W;
    labelWidths = labels.map((b) => b.offsetWidth);
  }
  function resize() {
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    if (!renderer || !W || !H || (W === box.W && H === box.H)) return;
    box.W = W;
    box.H = H;
    const most = skip > 1 ? 1.25 : small ? 1.75 : 2;
    renderer.resize(W, H, Math.min(window.devicePixelRatio || 1, most));
    layout();
    nameTargets(h1, stage, particles.name, rnd);
  }
  const watch = new ResizeObserver(() => {
    if (!running) return;
    resize();
    layout();
  });

  /* ---------- pointer ---------- */
  const mouse = { x: 0, y: 0, downX: 0, downY: 0, downAt: 0, down: false, moved: false };
  /** over the stage and not over a control */
  let pointing = false;
  let tiltX = 0;
  let tiltY = 0;
  let taps: number[] = [];
  let nameBackAt = 0;

  const buzz = (ms: number) => {
    if (coarse) navigator.vibrate?.(ms);
  };
  const lightUp = (button: HTMLElement, e: { clientX: number; clientY: number }) => {
    const r = button.getBoundingClientRect();
    button.style.setProperty("--x", `${e.clientX - r.left}px`);
    button.style.setProperty("--y", `${e.clientY - r.top}px`);
  };
  const atName = () => cam.ray(mouse.x, mouse.y).point(cam.d);

  function track(e: PointerEvent) {
    const r = stage.getBoundingClientRect();
    const target = e.target instanceof Element ? e.target : null;
    const isMouse = e.pointerType === "mouse";
    mouse.x = e.clientX - r.left;
    mouse.y = e.clientY - r.top;
    if (isMouse && !reduced) {
      tiltX = (mouse.x / box.W) * 2 - 1;
      tiltY = (mouse.y / box.H) * 2 - 1;
    }
    const onControl = !!target?.closest("button, a, header, dialog, [data-part='panel']");
    pointing = (isMouse || mouse.down) && !onControl && stage.contains(target);
    if (mouse.down && Math.hypot(mouse.x - mouse.downX, mouse.y - mouse.downY) > 12)
      mouse.moved = true;
    const button = target?.closest<HTMLElement>("[data-act]");
    if (button && isMouse) lightUp(button, e);
  }
  on(window, ["pointermove"], track);
  on(stage, ["pointerdown"], (e) => {
    const target = e.target as Element;
    if (e.button || target.closest("button, a, dialog, [data-part='panel']")) return;
    mouse.down = true;
    track(e);
    mouse.downX = mouse.x;
    mouse.downY = mouse.y;
    mouse.downAt = m.now;
    mouse.moved = false;
    if (e.pointerType !== "mouse") Object.assign(v.pointer, atName());
  });
  on(window, ["pointerup"], (e) => {
    if (!mouse.down) return;
    mouse.down = false;
    if (v.s < 0.3) strikeName();
    else if (v.s > 0.9 && !mouse.moved) {
      const hit = find();
      if (hit) {
        buzz(12);
        state.touring = false;
        if (hit.trip?.req) view.open({ req: hit.trip.req });
        else actions.hit(hit);
        publish();
      }
    }
    v.charge = 0;
    if (e.pointerType !== "mouse") pointing = false;
  });
  on(window, ["pointercancel"], () => {
    mouse.down = false;
    pointing = false;
  });
  on(document.documentElement, ["pointerleave"], () => {
    pointing = false;
  });
  on(stage, ["contextmenu"], (e) => {
    // a long press charges the name; it must not open a menu
    if (coarse) e.preventDefault();
  });
  // a control under the pointer, or in focus, lights up what it is about to change
  on(ui, ["pointerover", "focusin"], (e) => {
    if (e instanceof PointerEvent && e.pointerType !== "mouse") return;
    const button = (e.target as Element).closest<HTMLElement>("[data-act]");
    v.preview = (button?.dataset.act as Action | undefined) ?? null;
    v.target = -1;
    if (v.preview === "kill") actions.aim();
  });
  on(ui, ["pointerleave" as "pointerout", "focusout"], () => {
    v.preview = null;
  });

  function find() {
    const over = findPart(cam, mouse.x, mouse.y, (i) => m.pods[i].on, coarse);
    return findTrip(cam, v.trips, mouse.x, mouse.y, over, coarse) ?? over;
  }

  /** A click or a let-go on the name: a blast, stronger after a long hold. */
  function strikeName() {
    if (reduced || (mouse.moved && v.charge < 0.15)) return;
    const power = v.charge > 0.15 ? 1.2 + v.charge * 1.5 : 1.35;
    v.shock(v.pointer.x, v.pointer.y, power);
    buzz(power > 1.4 ? 30 : 12);
    taps = [...taps.filter((t) => m.now - t < 2.6), m.now];
    if (taps.length < 3) return;
    taps = [];
    nameTargets(h1, stage, particles.name, rnd, "200 OK");
    nameBackAt = m.now + 3;
  }

  /* ---------- controls ---------- */
  function setTab(tab: number, byTour = false) {
    if (tab !== state.tab) requestAnimationFrame(() => mount(true));
    v.focus = tab;
    statsIn = 0;
    stale = true;
    publish({ tab, touring: byTour && state.touring, say: { text: VIEWS[tab].status } });
  }

  /** A bolt from the pressed button to the part it changes. */
  function fire(a: Action, e: Press, land: () => void) {
    const s = stage.getBoundingClientRect();
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.detail ? e.clientX : r.left + r.width / 2) - s.left;
    const y = (e.detail ? e.clientY : r.top + r.height / 2) - s.top;
    const goal = actions.goal(a);
    const from = cam.ray(x, y).point(cam.project(goal.x, goal.y, goal.z).w * 0.86);
    v.bolts.push({ a: from, b: goal, t: 0, land });
  }
  function press(a: Action, e: Press) {
    state.touring = false;
    buzz(8);
    const button = e.currentTarget as HTMLElement;
    if (e.detail) lightUp(button, e);
    // restarts the flash when the button is pressed again before it ended
    button.removeAttribute("data-hit");
    void button.offsetWidth;
    button.setAttribute("data-hit", "");
    if (reduced) {
      actions.run[a]();
      publish();
      return;
    }
    const pod = a === "kill" ? actions.aim() : -1;
    if (pod >= 0) {
      const at = actions.goal(a);
      fire(a, e, () => {
        actions.land(a, at);
        actions.kill(pod);
      });
      publish();
      return;
    }
    actions.run[a]();
    const at = actions.goal(a);
    fire(a, e, () => actions.land(a, at));
    publish();
  }

  /* ---------- tour ---------- */
  const tour = { step: 0, t: 0, done: 0 };
  function runTour(dt: number) {
    const now = TOUR[tour.step];
    if (state.tab !== now.tab) setTab(now.tab, true);
    tour.t += dt;
    while (tour.done < now.steps.length && tour.t >= now.steps[tour.done][0]) {
      actions.run[now.steps[tour.done][1]]();
      tour.done++;
      publish();
    }
    if (tour.t < now.seconds) return;
    tour.step = (tour.step + 1) % TOUR.length;
    tour.t = 0;
    tour.done = 0;
    setTab(TOUR[tour.step].tab, true);
  }
  /** Out of sight, the hero goes back to the whole system, so that is what a visitor returns to. */
  function backToSystem() {
    if (!state.tab) return;
    Object.assign(tour, { step: 0, t: 0, done: 0 });
    setTab(0, true);
  }
  function toggleTour() {
    Object.assign(tour, { step: 0, t: 0, done: 0 });
    state.touring = !state.touring;
    if (state.touring) setTab(0, true);
    else publish();
  }

  /* ---------- scroll: one gesture, one stop ---------- */
  // the tour changes tabs, which would take the focus away from a keyboard user
  on(ui, ["focusin"], (e) => {
    if (!state.touring || !(e.target as Element).matches(":focus-visible")) return;
    state.touring = false;
    publish();
  });
  let wantFocus = false;
  const heroY = () => window.scrollY - top;
  const locked = () => document.body.hasAttribute("data-scroll-locked");
  const goTo = (y: number) => glide(top + y);
  const gate = createWheelGate();
  const releaseWheel = reduced
    ? () => {}
    : interceptWheel(({ deltaY, event }) => {
        if (event.type !== "wheel" || event.ctrlKey || !deltaY) return true;
        // touch devices snap in CSS; a scripted scroll would fight it
        if (coarse || (event.target as Element).closest("dialog")) return "native";
        const { pass, to } = gate(deltaY, heroY(), box.H, performance.now());
        if (to !== undefined) goTo(to);
        return pass;
      });
  let restTimer = 0;
  let lastY = window.scrollY;
  let direction = 1;
  if (!reduced && !coarse)
    on(window, ["scroll"], () => {
      if (window.scrollY !== lastY) direction = Math.sign(window.scrollY - lastY);
      lastY = window.scrollY;
      clearTimeout(restTimer);
      restTimer = window.setTimeout(() => {
        const to = locked() ? null : finishAt(heroY(), box.H, direction);
        if (to !== null) goTo(to);
      }, 170);
    });
  on(window, ["keydown"], (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || locked()) return;
    const target = e.target as Element;
    if (target.closest?.("input, textarea, select, dialog, [contenteditable]")) return;
    if (e.key === " " && target.closest?.("button, a")) return;
    const y = heroY();
    const down = ["ArrowDown", "PageDown"].includes(e.key) || (e.key === " " && !e.shiftKey);
    const up = ["ArrowUp", "PageUp"].includes(e.key) || (e.key === " " && e.shiftKey);
    if (down && y < box.H - 8) goTo(box.H);
    else if (up && y > 8 && y < box.H + 8) goTo(0);
    else return;
    e.preventDefault();
  });

  /* ---------- the panel is built from pieces too ---------- */
  /** everything stands: false while it is taken apart, and before it was built */
  let standing = false;
  let leaving = false;
  let lastShown = 0;
  let moves: Animation[] = [];
  /** The parts of the panel, from top to bottom. */
  const bits = (viewOnly: boolean) => {
    const parts = (at: Element | null, selector: string) => [
      ...(at?.querySelectorAll<HTMLElement>(selector) ?? []),
    ];
    const open = panel.querySelector('[role="tabpanel"][data-on]');
    const inView = parts(open, "h2, p, li, [data-slot=button]");
    if (viewOnly) return [...inView, part("read")];
    const head = parts(panel, "dl > div, [role=tab]");
    const foot = parts(panel, '[aria-live], [data-part="span"], [data-part="traced"]');
    return [...head, ...inView, ...foot, part("read"), quiet];
  };
  /** Lowers the panel's parts into place one by one, the lowest first, or lifts them off again. */
  function mount(viewOnly = false, off = false) {
    if (reduced) return;
    if (!viewOnly) for (const a of moves) a.cancel();
    moves = viewOnly ? moves.filter((a) => a.playState !== "finished") : [];
    const list = bits(viewOnly).filter((el) => el.getClientRects().length);
    const up = { translate: "0 -44px", opacity: 0 };
    for (const [i, el] of list.entries()) {
      const turn = off ? i : list.length - 1 - i;
      const a = el.animate(off ? [{}, up] : [up, {}], {
        duration: off ? 240 : viewOnly ? 380 : 520,
        delay: turn * (off ? 8 : viewOnly ? 22 : 48),
        easing: off ? "cubic-bezier(0.5, 0, 0.9, 0.5)" : "cubic-bezier(0.2, 1.15, 0.35, 1)",
        fill: off ? "both" : "backwards",
      });
      moves.push(a);
    }
  }
  /** Builds when the visitor is on the way in, and takes apart on the way out. */
  function stepBuild(dt: number, shown: number) {
    if (reduced) {
      build.settle();
      standing = true;
      return;
    }
    const was = standing;
    if (shown >= 0.985 || (shown > 0.6 && shown > lastShown)) standing = true;
    else if (shown < lastShown) standing = false;
    if (leaving) standing = false;
    lastShown = shown;
    if (standing !== was) mount(false, !standing);
    build.step(dt, standing, v.focus);
  }

  /** Runs the traffic of a system that stands, after its first order. */
  let onScreen = false;
  function stepTraffic(dt: number) {
    const shown = v.s > 0.9 && v.out < 0.5;
    if (shown && !onScreen) actions.close();
    onScreen = shown;
    const whole = shown && standing && build.done(v.focus);
    v.flowing = whole;
    if (whole && !v.open && !v.lead) actions.open();
    m.step(dt, shown && v.open);
    if (shown) actions.tick(dt, whole);
    if (whole && v.open && state.touring && v.s > 0.97) runTour(dt);
  }

  /* ---------- a link to another page: the system comes apart first ---------- */
  let nextPage = "";
  let leaveTimer = 0;
  function takeApart(since: number) {
    if (!build.gone() && performance.now() - since < LEAVE_MAX) {
      leaveTimer = window.setTimeout(takeApart, 20, since);
      return;
    }
    go(nextPage);
    nextPage = "";
    // the page did not come (no network): the system is built again
    leaveTimer = window.setTimeout(() => {
      leaving = false;
    }, PAGE_MAX);
  }
  on(
    window,
    ["click"],
    (e) => {
      const covered = locked() || document.documentElement.hasAttribute("data-menu");
      if (reduced || covered || !onScreen || v.out > 0.3 || !running) return;
      const page = pageOf(e, window.location);
      if (!page) return;
      // Next's link still runs its own click handler, but leaves the page switch to us
      e.preventDefault();
      const already = nextPage !== "";
      nextPage = page;
      if (already) return;
      leaving = true;
      clearTimeout(leaveTimer);
      takeApart(performance.now());
    },
    true,
  );

  /* ---------- frame ---------- */
  let running = false;
  let raf = 0;
  let last = 0;
  let statsIn = 0;
  let tipKey = "";
  let readKey = "";
  let logIn = 0;
  let tagKey = "";
  let tagWidth = 0;
  let tagUntil = 0;
  let frames = 0;
  let spent = 0;

  let measureIn = 0;
  let tracedAt = 0;
  /** The trace follows the newest answer, but gives each one time to be read. */
  function chooseTraced() {
    const line = m.logs.findLast((l) => l.req?.status);
    const mine = m.logs.findLast((l) => l.req?.own && l.req.status);
    const next = mine?.req && mine !== lastMine ? mine.req : line?.req;
    const hold = m.traced?.own ? 3.5 : 1.2;
    if (!next || next === m.traced || (m.now - tracedAt < hold && !next.own)) return;
    if (mine?.req === next) lastMine = mine;
    m.traced = next;
    tracedAt = m.now;
  }
  let lastMine: (typeof m.logs)[number] | undefined;
  function writeStats() {
    const num = (n: number) => Math.round(n).toLocaleString("en");
    if (m.now >= measureIn) {
      measureIn = m.now + 0.5;
      m.measure();
    }
    const { rps, p95, failed } = m.seen;
    setText(part("rps"), num(rps));
    setText(part("p95"), p95 ? num(p95) : "–");
    setText(
      part("failed"),
      `${failed >= 10 ? Math.round(failed) : failed.toFixed(failed < 0.05 ? 0 : 1)}%`,
    );
    setText(part("pods"), `${m.live().length}/${m.scheduled()}`);
    const share = reduced ? "only yours" : `1 in ${m.oneIn()} requests`;
    setText(part("share"), `simulated, ${share} shown`);
    part("p95").toggleAttribute("data-hot", p95 > 300);
    part("failed").toggleAttribute("data-hot", failed > 1);
    chooseTraced();

    if (!state.tab) {
      const t = m.offline ? null : m.traced;
      const pod = t?.pod?.split("-").at(-1);
      setText(
        part("traced").children[0],
        t ? `${t.method} ${t.path}` : m.offline ? "no network" : "waiting for a request",
      );
      setText(
        part("traced").children[1],
        t ? `${t.status}${pod ? ` · ${pod}` : ""} · ${t.ms} ms` : "",
      );
      part("traced").toggleAttribute("data-bad", !!t && t.status >= 300);
      for (const [i, s] of trace(m, t).entries()) {
        setText(spans[i].children[0], s.name);
        setText(spans[i].children[2], s.value);
        const bar = spans[i].children[1].firstElementChild as HTMLElement;
        bar.style.transform = `translateX(${s.start * 100}%) scaleX(${s.width})`;
      }
      return;
    }
    const rows = readout(m, state.tab);
    const key = JSON.stringify(rows);
    if (key === readKey) return;
    readKey = key;
    part("read").replaceChildren(
      ...rows.map(({ label, value, tone }) => {
        const row = document.createElement("div");
        const shown = element("span", value);
        if (tone) shown.dataset.tone = tone;
        row.append(element("span", label), shown);
        return row;
      }),
    );
  }

  /** The parts of the page that follow the scroll and the camera. */
  function writeDom() {
    const { s } = v;
    const at = s < 0.32 ? "name" : s > 0.72 ? "system" : "between";
    if (stage.dataset.at !== at) {
      stage.dataset.at = at;
      if (at === "system" && wantFocus) {
        wantFocus = false;
        root.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({
          preventScroll: true,
        });
      }
    }
    const nameShown = 1 - smooth(0, 0.32, s);
    intro.style.opacity = `${nameShown}`;
    intro.style.transform = `translateY(${(nameShown - 1) * 40}px)`;
    ui.style.opacity = `${smooth(0.72, 0.98, s)}`;

    const narrow = box.x < 65;
    for (const [i, label] of labels.entries()) {
      const { x, lift } = LAYER_LABELS[i];
      const q = cam.project(x, [Y.ui, Y.api, Y.pod, Y.db][i] + lift, 0);
      const left = narrow ? 8 : Math.max(box.x, q.x - labelWidths[i] + 10);
      label.style.transform = `translate(${left}px, ${q.y - 18}px)`;
      // a name comes with its layer
      const shown = label.hasAttribute("data-on") ? smooth(0.5, 1, build.joined[i]) : 0;
      label.style.opacity = shown.toFixed(2);
    }
    for (const [i, bar] of bars.entries()) {
      const share = state.touring ? clamp(tour.t / TOUR[tour.step].seconds, 0, 1) : 1;
      bar.style.transform = `scaleX(${i === state.tab ? share : 0})`;
    }
    writeTag();
    if (coarse) return;
    const { hover } = v;
    const words = hover ? describe(m, hover) : null;
    if (words && words.join() !== tipKey) {
      tipKey = words.join();
      setText(tipName, words[0]);
      setText(tipHint, words[1]);
    }
    tip.style.opacity = words ? "1" : "0";
    stage.style.cursor = words ? "pointer" : "";
    if (!words) return;
    const x = Math.min(mouse.x + 16, box.W - tip.offsetWidth - 12);
    tip.style.transform = `translate(${x}px, ${Math.min(mouse.y + 18, box.H - 44)}px)`;
  }

  const head: Vec = { x: 0, y: 0, z: 0 };
  /** The words that travel with a request: the one the visitor opened, their newest order, or the first one. */
  function writeTag() {
    const q =
      v.trips.find((t) => t.req && t.req === v.picked) ??
      v.trips.findLast((t) => t.own && t.req) ??
      v.lead;
    if (q?.req && v.s > 0.9) {
      const words = [`${q.req.method} ${q.req.path}`, stageOf(q)];
      if (words.join() !== tagKey) {
        tagKey = words.join();
        setText(tagName, words[0]);
        setText(tagState, words[1]);
        tagWidth = tag.offsetWidth;
      }
      posAt(q.path, Math.min(q.t, q.end), head);
      const { x, y } = cam.project(head.x, head.y, head.z);
      const left = clamp(x + 14, 8, box.W - tagWidth - 8);
      // with a tab open, a request can be out of the picture: its words stay at the edge
      const down = clamp(y - 38, box.y, floor - 34);
      tag.style.transform = `translate(${left}px, ${down}px)`;
      // the answer stays for a moment after the request is gone
      tagUntil = v.hover?.trip === q ? 0 : m.now + 1;
    }
    tag.style.opacity = m.now < tagUntil ? "1" : "0";
  }

  function slowDown(gap: number) {
    if (skip > 1 || gap > 100) return;
    frames++;
    spent += gap;
    if (frames < 60) return;
    if (spent / frames > SLOW) {
      skip = 2;
      box.W = 0; // forces a new canvas size
      resize();
    }
    frames = 0;
    spent = 0;
  }

  function frame(time: number) {
    raf = requestAnimationFrame(frame);
    const gap = time - last;
    last = time;
    const y = heroY();
    link.passed = clamp(y / box.H - 1, 0, 1);
    if (link.passed > 0.6) backToSystem();
    if (document.hidden || locked() || link.passed > 0.95) return;
    const dt = clamp(gap / 1000, 0.001, 0.033);
    slowDown(gap);

    const shown = clamp(y / box.H, 0, 1);
    stepBuild(dt, shown);
    v.s = reduced ? Math.round(shown) : mix(v.s, shown, ease(dt, 14));
    if (Math.abs(v.s - shown) < 0.001) v.s = shown;
    v.out = reduced ? 0 : link.passed;
    if (v.s < 0.2) backToSystem();
    v.light = document.documentElement.classList.contains("light");

    if (stale) {
      stale = false;
      layout();
    }
    stepTraffic(dt);
    const rate = reduced ? Number.POSITIVE_INFINITY : v.s < 0.98 ? 9 : 3.1;
    const shot = shotFor(state.tab, box, v.s);
    cam.move(shot, tiltX * 0.05 + 0.24 * v.s, dt, rate);
    cam.update(box.W, box.H, tiltY * 0.02);

    const onName = pointing && v.s < 0.4;
    if (onName) {
      const p = atName();
      v.pointer.x = mix(v.pointer.x, p.x, ease(dt, 16));
      v.pointer.y = mix(v.pointer.y, p.y, ease(dt, 16));
    }
    v.vortexOn = onName && v.s < 0.3 && !reduced;
    v.holding = v.vortexOn && mouse.down && m.now - mouse.downAt > 0.2;
    v.hover = v.s > 0.9 && pointing ? find() : null;
    if (nameBackAt && m.now > nameBackAt) {
      nameBackAt = 0;
      nameTargets(h1, stage, particles.name, rnd);
    }
    v.step(dt);
    build.pose(v);
    draw(dt);
    writeDom();
    statsIn -= dt;
    if (statsIn <= 0 && v.s > 0.5) {
      statsIn = 0.15;
      writeStats();
    }
    logIn -= dt;
    if (logIn <= 0 && v.s > 0.5) {
      logIn = 0.25;
      view.write();
    }
  }
  function draw(dt: number) {
    const colors = v.light ? LIGHT : DARK;
    link.tint = colors.db;
    const scale = pointScale(cam.d) * (v.light ? 0.94 : 1);
    swarm.n = stepParticles(
      particles,
      v,
      m,
      build,
      colors,
      dt,
      scale * (skip > 1 ? 1.25 : 1),
      swarm.data,
      skip,
    );
    extras.n = writeExtras(v, m, build, colors, scale, extras.data);
    links.n = writeLinks(v, m, build, colors, links.data);
    renderer?.draw(cam, [swarm, extras], links, v.light, Math.min(0.45, v.out * 1.8));
  }

  /* ---------- start and stop ---------- */
  async function start() {
    // the points copy the heading's letters, so its font has to be there first
    const late = new Promise((done) => setTimeout(done, 1500));
    await Promise.race([document.fonts.ready, late]);
    if (stop.signal.aborted) return;
    running = true;
    resize();
    v.s = clamp(heroY() / box.H, 0, 1);
    if (reduced) v.s = Math.round(v.s);
    cam.move(shotFor(state.tab, box, v.s), 0.24 * v.s, 0, Number.POSITIVE_INFINITY);
    cam.update(box.W, box.H);
    build.pose(v);
    draw(0); // every point starts in its place
    watch.observe(stage);
    watch.observe(panel);
    stage.dataset.live = "";
    document.documentElement.dataset.stops = "";
    publish();
    if (v.s < 0.1) {
      const r = h1.getBoundingClientRect();
      const s = stage.getBoundingClientRect();
      const world = nameSpace(box.W, box.H);
      Object.assign(v.pointer, {
        x: world.x(r.left - s.left + r.width / 2),
        y: world.y(r.top - s.top + r.height / 2),
      });
      v.shock(v.pointer.x, v.pointer.y, 0.8);
    }
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  start();

  return {
    setTab,
    press,
    toggleTour,
    /** The first screen's button: down to the system, with the keyboard focus on its tabs. */
    enter() {
      wantFocus = true;
      goTo(box.H || stage.clientHeight);
    },
    destroy() {
      view.destroy();
      stop.abort();
      cancelAnimationFrame(raf);
      clearTimeout(restTimer);
      clearTimeout(leaveTimer);
      for (const a of moves) a.cancel();
      watch.disconnect();
      releaseWheel();
      renderer.destroy();
      delete stage.dataset.live;
      delete document.documentElement.dataset.stops;
      stage.dataset.at = "name";
      for (const el of [intro, ui, stage]) el.removeAttribute("style");
    },
  };
}

function element(tag: "div" | "span", text: string) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}
