import css from "./Console.module.css";
import { FILTERS } from "./log";

/**
 * The log of the simulated system: a few quiet lines that open into a console, docked under the
 * system on a wide window and a sheet from the bottom on a phone. Only the frame is React;
 * `log-view.ts` writes the lines, many times a minute.
 */
export function Console() {
  return (
    <>
      <div data-part="quiet" className={css.quiet}>
        <div data-part="lines" className={`${css.list} ${css.lines}`} aria-hidden="true" />
        <button type="button" data-open-log>
          Open the log
        </button>
      </div>
      <dialog data-part="console" className={css.console} aria-label="Log" data-lenis-prevent>
        <div data-part="grip" className={css.head}>
          <p>
            Log <span data-part="share">simulated, 1 in 16 requests shown</span>
          </p>
          <button type="button" data-part="follow" className={css.follow}>
            Live
          </button>
          <button type="button" data-part="close" className={css.close} aria-label="Close the log">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3.5 3.5l9 9m0-9l-9 9" />
            </svg>
          </button>
        </div>
        <fieldset data-part="filters" className={css.filters} aria-label="Show">
          {FILTERS.map(([id, text]) => (
            <button key={id} type="button" data-filter={id} aria-pressed={id === "all"}>
              {text}
            </button>
          ))}
        </fieldset>
        <div className={css.body}>
          <fieldset
            data-part="rows"
            className={`${css.list} ${css.rows}`}
            aria-label="Lines, newest last"
          />
          <section data-part="detail" className={css.detail} aria-label="Details">
            <button type="button" data-part="back" className={css.back}>
              Back to the log
            </button>
            <div data-part="facts" className={css.facts} />
          </section>
        </div>
      </dialog>
    </>
  );
}

/** The newest line, above the tabs of a phone. */
export const Ticker = () => (
  <button
    type="button"
    data-open-log
    className={`${css.list} ${css.ticker}`}
    aria-label="Open the log"
  >
    <span data-part="ticker" />
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4 10l4-4 4 4" />
    </svg>
  </button>
);
