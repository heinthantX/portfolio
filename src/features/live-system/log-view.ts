import { type Filter, KEEP, type Line, passes, type Req } from "./log";
import type { Model } from "./model";
import { type Details, lineDetails, requestDetails } from "./traffic";

/** The last letters of a pod's name: enough to tell which cube a line came from. */
const tail = (who: string) => /^api-\w+-(\w+)$/.exec(who)?.[1] ?? "";

/** Where the console is a sheet over the page and not docked beside the panel. */
const SHEET = "(max-width: 767px), (max-height: 560px)";
/** Lines shown while the console is closed. */
const QUIET = 4;
/** Lines stand still for this long after the mouse moved over them, ms. */
const AIM = 1500;
/** A sheet dragged down this far closes. */
const DROP = 90;

export interface LogViewOptions {
  part: (name: string) => HTMLElement;
  openers: Iterable<HTMLElement>;
  signal: AbortSignal;
  /** a request was opened, or null when none is any more */
  onPick: (req: Req | null) => void;
  /** the console takes room, or gives it back */
  onLayout: () => void;
}

export type LogView = ReturnType<typeof createLogView>;

/** Writes the model's log into the page, and runs the console. */
export function createLogView(m: Model, options: LogViewOptions) {
  const { part, openers, signal, onPick, onLayout } = options;
  const quiet = part("quiet");
  const lines = part("lines");
  const ticker = part("ticker");
  const dialog = part("console") as HTMLDialogElement;
  const grip = part("grip");
  const filters = part("filters");
  const followButton = part("follow");
  const rows = part("rows");
  const back = part("back");
  const facts = part("facts");

  /** the newest line written: closed, and in the console */
  let seen = 0;
  let last = 0;
  let filter: Filter = "all";
  let follow = true;
  /** by row, for a click */
  const shown = new Map<Element, Line>();
  /** the one row the Tab key stops at */
  let tabRow: HTMLElement | null = null;
  /** where the list was scrolled to last, by itself or by the visitor */
  let lastTop = 0;
  let picked: { line?: Line; req?: Req } | null = null;
  let factsKey = "";
  const sheet = window.matchMedia(SHEET);
  /** A line must not move away while the visitor aims at it. A mouse that only rests there is not aiming. */
  const aiming = [rows, quiet].map((el) => {
    let at = 0;
    let where = "";
    el.addEventListener(
      "pointermove",
      (e) => {
        const here = `${e.clientX},${e.clientY}`;
        // the browser also sends one when the lines move under a mouse at rest
        if (e.pointerType !== "mouse" || here === where) return;
        where = here;
        at = performance.now() + AIM;
      },
      { signal },
    );
    el.addEventListener("pointerleave", () => (at = 0), { signal });
    return () => performance.now() < at;
  });
  const live = () => follow && !aiming[0]();

  /* ---------- lines ---------- */
  function button(line: Line) {
    const el = document.createElement("button");
    el.type = "button";
    el.tabIndex = -1;
    el.dataset.source = line.source;
    if (line.tone) el.dataset.tone = line.tone;
    const kind = line.status ? `${line.status}` : line.source;
    const ms = line.ms === undefined ? "" : `${line.ms} ms`;
    el.append(
      cell("time", line.time),
      cell("kind", kind),
      cell("text", line.text),
      cell("who", line.who),
      cell("pod", tail(line.who)),
      cell("ms", ms),
    );
    return el;
  }
  const isPicked = (line: Line) =>
    picked !== null && (line === picked.line || (!!line.req && line.req === picked.req));

  function stopAt(row: HTMLElement | null) {
    if (tabRow) tabRow.tabIndex = -1;
    tabRow = row;
    if (row) row.tabIndex = 0;
  }
  function append() {
    // lines were dropped while the list stood still: start over, a gap would look like silence
    if ((m.logs[0]?.n ?? 0) > last + 1) clear();
    const fresh = m.logs.filter((line) => line.n > last && passes(line, filter));
    last = m.logs.at(-1)?.n ?? 0;
    if (!fresh.length) return;
    for (const line of fresh) {
      const row = button(line);
      if (isPicked(line)) row.setAttribute("aria-current", "true");
      shown.set(row, line);
      rows.append(row);
    }
    while (rows.childElementCount > KEEP && rows.firstElementChild) {
      shown.delete(rows.firstElementChild);
      rows.firstElementChild.remove();
    }
    if (!tabRow?.isConnected || !rows.contains(document.activeElement))
      stopAt(rows.lastElementChild as HTMLElement);
    toEnd();
  }
  function toEnd() {
    rows.scrollTop = rows.scrollHeight;
    lastTop = rows.scrollTop;
  }
  function clear() {
    rows.replaceChildren();
    shown.clear();
    last = 0;
  }
  function writeFollow() {
    const waiting = m.logs.filter((line) => line.n > last && passes(line, filter)).length;
    const on = live() || (follow && !waiting);
    followButton.toggleAttribute("data-live", on);
    const text = on ? "Live" : waiting ? `Paused, ${waiting} new` : "Paused";
    if (followButton.textContent !== text) followButton.textContent = text;
  }
  function setFollow(on: boolean) {
    follow = on;
    if (on) {
      append();
      toEnd();
    }
    writeFollow();
  }

  /* ---------- details ---------- */
  function writeFacts() {
    if (!picked) return;
    const { line, req } = picked;
    const details = req ? requestDetails(req) : line && lineDetails(line);
    const key = JSON.stringify(details);
    if (!details || key === factsKey) return;
    factsKey = key;
    facts.replaceChildren(...detailNodes(details));
  }
  function pick(next: typeof picked) {
    picked = next;
    factsKey = "";
    dialog.toggleAttribute("data-detail", next !== null);
    for (const [row, line] of shown)
      if (isPicked(line)) row.setAttribute("aria-current", "true");
      else row.removeAttribute("aria-current");
    writeFacts();
    onPick(next?.req ?? null);
    // a narrow console shows the details over the list
    const over = next !== null && back.offsetWidth > 0;
    rows.inert = over;
    if (over) {
      facts.parentElement?.scrollTo(0, 0);
      back.focus({ preventScroll: true });
    } else if (!next) tabRow?.focus({ preventScroll: true });
  }

  /* ---------- open and close ---------- */
  function open(next: typeof picked = null) {
    if (!dialog.open) {
      dialog.style.removeProperty("--drag");
      dialog.dataset.as = sheet.matches ? "sheet" : "dock";
      if (sheet.matches) {
        dialog.showModal();
        document.documentElement.style.overflow = "hidden";
      } else dialog.show();
      setFollow(true);
      onLayout();
    }
    if (next) pick(next);
  }
  const close = () => dialog.close();
  const on = <K extends keyof HTMLElementEventMap>(
    el: HTMLElement,
    name: K,
    fn: (e: HTMLElementEventMap[K]) => void,
  ) => el.addEventListener(name, fn, { signal });

  on(dialog, "close", () => {
    document.documentElement.style.overflow = "";
    picked = null;
    rows.inert = false;
    dialog.removeAttribute("data-detail");
    onPick(null);
    onLayout();
  });
  document.addEventListener(
    "keydown",
    (e) => {
      const inside = dialog.contains(e.target as Node) || e.target === document.body;
      if (e.key !== "Escape" || !dialog.open || !inside) return;
      e.preventDefault();
      close();
    },
    { signal },
  );
  on(dialog, "click", (e) => {
    if (e.target === dialog) close(); // beside the sheet
  });
  sheet.addEventListener("change", () => dialog.open && close(), { signal });
  for (const el of openers) on(el, "click", () => open());
  on(part("close"), "click", close);
  on(back, "click", () => pick(null));
  on(followButton, "click", () => setFollow(!follow));
  on(filters, "click", (e) => {
    const chosen = (e.target as Element).closest<HTMLElement>("[data-filter]");
    if (!chosen) return;
    filter = chosen.dataset.filter as Filter;
    for (const el of filters.children) el.setAttribute("aria-pressed", String(el === chosen));
    clear();
    setFollow(true);
  });

  on(rows, "click", (e) => {
    const row = (e.target as Element).closest<HTMLElement>("button");
    const line = row && shown.get(row);
    if (!line) return;
    stopAt(row);
    pick({ line, req: line.req });
  });
  on(rows, "scroll", () => {
    const moved = rows.scrollTop - lastTop;
    lastTop = rows.scrollTop;
    if (!moved) return;
    const end = rows.scrollHeight - rows.scrollTop - rows.clientHeight < 24;
    if (follow && !end) setFollow(false);
    else if (!follow && end && moved > 0 && !rows.querySelector(":focus-visible")) setFollow(true);
  });
  // a finger on the list stops it
  on(rows, "pointerdown", (e) => {
    if (e.pointerType !== "mouse" && follow) setFollow(false);
  });
  on(rows, "focusin", (e) => {
    const row = e.target as HTMLElement;
    if (!row.matches("button")) return;
    stopAt(row);
    // the list stands still for the keyboard
    if (row.matches(":focus-visible") && follow) setFollow(false);
  });
  on(rows, "keydown", (e) => {
    const row = document.activeElement;
    const to = {
      ArrowUp: row?.previousElementSibling,
      ArrowDown: row?.nextElementSibling,
      Home: rows.firstElementChild,
      End: rows.lastElementChild,
    }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    (to as HTMLElement | null)?.focus();
  });
  on(lines, "click", (e) => {
    const row = (e.target as Element).closest("button");
    const line = row && quietLines[[...lines.children].indexOf(row)];
    if (line) open({ line, req: line.req });
  });

  // the sheet follows the finger down, and closes when it was dragged far enough
  let from = -1;
  on(grip, "pointerdown", (e) => {
    if (dialog.dataset.as !== "sheet" || (e.target as Element).closest("button")) return;
    from = e.clientY;
    grip.setPointerCapture(e.pointerId);
    dialog.setAttribute("data-drag", "");
  });
  on(grip, "pointermove", (e) => {
    if (from >= 0) dialog.style.setProperty("--drag", `${Math.max(0, e.clientY - from)}px`);
  });
  const letGo = (e: PointerEvent) => {
    if (from < 0) return;
    const far = e.type === "pointerup" && e.clientY - from > DROP;
    from = -1;
    dialog.removeAttribute("data-drag");
    if (far) close();
    else dialog.style.removeProperty("--drag");
  };
  on(grip, "pointerup", letGo);
  on(grip, "pointercancel", letGo);

  /* ---------- closed ---------- */
  let quietLines: Line[] = [];
  function writeQuiet() {
    const newest = m.logs.at(-1);
    for (const [i, row] of [...lines.children].entries())
      row.toggleAttribute("data-traced", !!m.traced && quietLines[i]?.req === m.traced);
    if (!newest || newest.n === seen || aiming[1]()) return;
    seen = newest.n;
    const { status, text, ms, tone } = newest;
    ticker.dataset.tone = tone ?? "";
    ticker.replaceChildren(
      cell("kind", status ? `${status}` : newest.source),
      cell("text", text),
      cell("ms", ms === undefined ? "" : `${ms} ms`),
    );
    quietLines = m.logs.slice(-QUIET);
    lines.replaceChildren(...quietLines.map(button));
    for (const [i, row] of [...lines.children].entries())
      row.toggleAttribute("data-traced", !!m.traced && quietLines[i]?.req === m.traced);
  }

  return {
    open,
    /** Brings the page up to date with the log. Called a few times a second. */
    write() {
      if (!dialog.open) {
        writeQuiet();
        return;
      }
      if (live()) append();
      writeFollow();
      writeFacts();
    },
    /** Its height while it is docked, else 0. */
    height: () => (dialog.open && dialog.dataset.as === "dock" ? dialog.offsetHeight : 0),
    destroy() {
      if (dialog.open) close();
      document.documentElement.style.overflow = "";
    },
  };
}

function node(tag: string, text = "", data: Record<string, string> = {}) {
  const el = document.createElement(tag);
  el.textContent = text;
  Object.assign(el.dataset, data);
  return el;
}
const cell = (name: string, text: string) => node("span", text, { cell: name });

function detailNodes({ title, state, tone, facts, spans, code }: Details) {
  const out: HTMLElement[] = [];
  const head = node("p");
  head.append(node("strong", title), node("span", state, { tone: tone ?? "" }));
  out.push(head);

  const total = spans.reduce((sum, s) => sum + s.ms, 0);
  if (total) {
    const bars = node("ul");
    let start = 0;
    for (const { name, ms } of spans) {
      const bar = node("i", "", { span: name });
      bar.style.left = `${(start / total) * 100}%`;
      bar.style.width = `${(ms / total) * 100}%`;
      start += ms;
      const track = node("span");
      track.append(bar);
      const row = node("li");
      row.append(
        node("span", name),
        track,
        node("span", `${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms`),
      );
      bars.append(row);
    }
    out.push(bars);
  }
  const list = node("dl");
  for (const [name, value] of facts) {
    const row = node("div");
    row.append(node("dt", name), node("dd", value));
    list.append(row);
  }
  out.push(list);
  for (const [name, text] of code) out.push(node("h3", name), node("pre", text));
  return out;
}
