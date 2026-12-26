"use client";

import { useLenis } from "lenis/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type KeyboardEvent,
  type MouseEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Eyebrow, StatusDot } from "@/components/site/primitives";
import { Button } from "@/components/ui/button";
import { type HeroLink, registerHero } from "@/features/home-stream/store";
import { Console, Ticker } from "./Console";
import { createEngine, type Engine, FIRST_UI, type Ui } from "./engine";
import css from "./LiveSystem.module.css";
import { SPANS } from "./readout";
import { type HeroCopy, StaticHero } from "./StaticHero";
import { ACTION_TEXT, type Action, LAYER_LABELS, VIEWS } from "./views";

const SYSTEM = "system";
const isRole = (a: Action) => a === "viewer" || a === "editor" || a === "admin";
const STATS = [
  ["rps", "req/s"],
  ["p95", "p95 ms"],
  ["failed", "non-2xx"],
  ["pods", "pods"],
];

/**
 * The home hero: the name in particles, and one screen down the simulated system it turns into.
 * The engine draws and simulates; React renders the text and the controls. Without WebGL the
 * same copy shows as a plain page.
 */
export function LiveSystem(copy: HeroCopy) {
  const { name, job, tagline, availability } = copy;
  const root = useRef<HTMLElement>(null);
  const engine = useRef<Engine | null>(null);
  const [ui, setUi] = useState(FIRST_UI);
  const [flat, setFlat] = useState(false);
  /** the tab whose list is open on a phone */
  const [listed, setListed] = useState(-1);
  const lenis = useLenis();
  const scroller = useRef(lenis);
  scroller.current = lenis;
  const { push } = useRouter();

  useEffect(() => {
    if (!root.current) return;
    const media = (q: string) => window.matchMedia(q).matches;
    const reduced = media("(prefers-reduced-motion: reduce)");
    const link: HeroLink = { centre: 0.5, passed: 0, tint: [0, 0, 0] };
    const made = createEngine({
      root: root.current,
      onUi: setUi,
      link,
      go: push,
      glide(top) {
        if (reduced) window.scrollTo({ top, behavior: "instant" });
        else if (media("(pointer: coarse)") || !scroller.current)
          window.scrollTo({ top, behavior: "smooth" });
        else
          scroller.current.scrollTo(top, {
            duration: 0.9,
            easing: (t) => 1 - (1 - t) ** 4,
            force: true,
          });
      },
    });
    if (!made) {
      setFlat(true);
      return;
    }
    engine.current = made;
    const leave = reduced ? undefined : registerHero(link);
    return () => {
      leave?.();
      made.destroy();
      engine.current = null;
    };
  }, [push]);

  // Snapping has to end in the same commit that hides this page. Any later and a phone snaps the
  // next page to its footer, the only stop left. A scroll still on its way would move that page too.
  useLayoutEffect(
    () => () => {
      delete document.documentElement.dataset.stops;
      const y = window.scrollY;
      window.scrollTo({ top: y, behavior: "instant" });
      scroller.current?.scrollTo(y, { immediate: true, force: true });
    },
    [],
  );

  if (flat) return <StaticHero {...copy} />;

  const open = (tab: number) => {
    setListed(-1);
    engine.current?.setTab(tab);
  };
  const onKey = (e: KeyboardEvent) => {
    const last = VIEWS.length - 1;
    const to: Record<string, number> = {
      ArrowRight: ui.tab === last ? 0 : ui.tab + 1,
      ArrowLeft: ui.tab === 0 ? last : ui.tab - 1,
      Home: 0,
      End: last,
    };
    const tab = to[e.key];
    if (tab === undefined) return;
    e.preventDefault();
    open(tab);
    document.getElementById(`layer-tab-${tab}`)?.focus({ preventScroll: true });
  };

  return (
    <section ref={root} data-live-hero aria-label="Introduction" className={css.hero}>
      <div data-part="stage" data-at="name" className={css.stage}>
        <canvas className={css.canvas} />
        <h1 data-part="name" className={css.name} aria-label={name}>
          {name.split(" ").map((word) => (
            <span key={word}>{word} </span>
          ))}
        </h1>

        <div data-part="intro" className={css.intro}>
          <Eyebrow>{job}</Eyebrow>
          <p className={css.tagline}>{tagline}</p>
          <p className={css.pitch}>
            I build and run web and mobile products end to end. Scroll down and my name becomes a
            system you can break.
          </p>
          <div className={css.buttons}>
            <Button asChild className="h-11">
              <a
                href={`#${SYSTEM}`}
                data-magnetic
                onClick={(e) => {
                  if (!engine.current) return;
                  e.preventDefault();
                  // Lenis listens for anchor clicks on the window and would start a second scroll
                  e.stopPropagation();
                  engine.current.enter();
                }}
              >
                Open the live system
              </a>
            </Button>
            <Button asChild variant="secondary" className="h-11">
              <Link href="/work" data-magnetic>
                View work
              </Link>
            </Button>
            <Button asChild variant="secondary" className="h-11">
              <Link href="/contact" data-magnetic>
                Get in touch
              </Link>
            </Button>
          </div>
          <div className={css.status}>
            <StatusDot ok={availability.open} label={availability.label} />
          </div>
          <p className={css.hint} aria-hidden="true">
            <span className={css.mouse}>Move over the name, click it, or press and hold</span>
            <span className={css.touch}>Tap the name, or press and hold it</span>
          </p>
        </div>

        <div data-part="ui" className={css.ui} data-tab={ui.tab}>
          <div aria-hidden="true" className={css.labels}>
            {LAYER_LABELS.map(({ text, tab }) => (
              <button
                key={text}
                type="button"
                tabIndex={-1}
                data-part="label"
                data-on={ui.tab === 0 || ui.tab === tab || undefined}
                onClick={() => open(tab)}
              >
                {text}
              </button>
            ))}
          </div>
          <div data-part="panel" className={css.panel} data-listed={listed === ui.tab || undefined}>
            <dl className={css.stats}>
              {STATS.map(([id, label]) => (
                <div key={id}>
                  <dt>{label}</dt>
                  <dd data-part={id}>0</dd>
                </div>
              ))}
            </dl>
            <div role="tablist" aria-label="Layers" className={css.tabs} onKeyDown={onKey}>
              {VIEWS.map(({ tab }, i) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  id={`layer-tab-${i}`}
                  aria-controls={`layer-${i}`}
                  aria-selected={ui.tab === i}
                  tabIndex={ui.tab === i ? 0 : -1}
                  onClick={() => open(i)}
                >
                  {tab}
                  <i data-part="bar" />
                </button>
              ))}
            </div>
            {VIEWS.map((view, i) => (
              <div
                key={view.tab}
                role="tabpanel"
                id={`layer-${i}`}
                aria-labelledby={`layer-tab-${i}`}
                data-on={ui.tab === i || undefined}
                className={css.view}
              >
                <div className={css.copy}>
                  <h2>{view.title}</h2>
                  <p>{view.text}</p>
                  <ul id={`layer-list-${i}`}>
                    {view.points.map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                </div>
                <div className={css.controls}>
                  {(i === 0 || ui.touring) && (
                    <Button
                      variant="secondary"
                      className={css.control}
                      onClick={() => engine.current?.toggleTour()}
                    >
                      {ui.touring ? "Stop the tour" : "Play the tour"}
                    </Button>
                  )}
                  {view.actions.map((action) => (
                    <Control
                      key={action}
                      action={action}
                      ui={ui}
                      onPress={(e) => engine.current?.press(action, e)}
                    />
                  ))}
                  <button
                    type="button"
                    className={css.more}
                    aria-expanded={listed === i}
                    aria-controls={`layer-list-${i}`}
                    onClick={() => {
                      if (ui.touring) engine.current?.toggleTour();
                      setListed(listed === i ? -1 : i);
                    }}
                  >
                    How I build it
                  </button>
                </div>
              </div>
            ))}
            <p className={css.say} aria-live={ui.touring ? "off" : "polite"}>
              {ui.say.lead && <strong>{ui.say.lead} </strong>}
              <Words text={ui.say.text} />
            </p>
            <div className={css.trace} aria-hidden="true">
              <p data-part="traced">
                <span />
                <span />
              </p>
              {SPANS.map((span) => (
                <div key={span} data-part="span">
                  <span>{span}</span>
                  <span className={css.track}>
                    <i data-span={span} />
                  </span>
                  <span />
                </div>
              ))}
            </div>
            <div data-part="read" className={css.read} />
            <Ticker />
          </div>
          <Console />
          <div data-part="tag" className={css.tag} aria-hidden="true">
            <span />
            <span />
          </div>
          <div data-part="tip" className={css.tip} aria-hidden="true">
            <span />
            <span />
          </div>
        </div>
      </div>
      <div className={css.stops} aria-hidden="true">
        <div data-stop />
        <div data-stop id={SYSTEM} />
      </div>
    </section>
  );
}

/** Whether a toggle is on; its text then says how to turn it back. */
function isOn(action: Action, ui: Ui) {
  if (action === "offline") return ui.offline;
  if (action === "spike") return ui.spiking;
  return action === "index" && !ui.indexed;
}

interface ControlProps {
  action: Action;
  ui: Ui;
  onPress: (e: MouseEvent<HTMLButtonElement>) => void;
}

function Control({ action, ui, onPress }: ControlProps) {
  const on = isOn(action, ui);
  const [off, back] = ACTION_TEXT[action];
  return (
    <Button
      variant="secondary"
      className={css.control}
      data-act={action}
      data-state={on ? "on" : undefined}
      aria-pressed={isRole(action) ? ui.role === action : undefined}
      onClick={onPress}
    >
      {on ? back : off}
    </Button>
  );
}

/** `{Tap}` is "Click" with a mouse and "Tap" on a touch screen. */
function Words({ text }: { text: string }) {
  const [before, after] = text.split("{Tap}");
  if (after === undefined) return text;
  return (
    <>
      {before}
      <span className={css.mouse}>Click</span>
      <span className={css.touch}>Tap</span>
      {after}
    </>
  );
}
