/**
 * The hero has two resting places: the name at 0 and the system one screen down. One gesture
 * moves one stop. Phones get this from CSS scroll snap; this is the wheel and trackpad half.
 */

/** Share of a screen a wheel gesture must cover to go on to the next stop. */
export const TRIP = 0.1;
/** A gesture is over once the wheel has been quiet for this long (ms). */
export const QUIET = 160;
/** Within this many px of a stop counts as on it. */
const ON = 8;

/**
 * Where a scroll that came to rest at `y` should finish, moving in direction `dir`; null when it
 * already rests on a stop or has left the hero. `h` is the height of one screen.
 */
export function finishAt(y: number, h: number, dir: number): number | null {
  if (y <= ON || y >= h - ON) return null;
  if (dir > 0) return y > h * TRIP ? h : 0;
  return y < h * (1 - TRIP) ? 0 : h;
}

/** `pass`: let the page scroll by this event. `to`: glide there now. */
export interface Verdict {
  pass: boolean;
  to?: number;
}

/**
 * Judges each wheel event. Inside the hero a gesture that covers TRIP glides to the next stop and
 * the rest of it (a trackpad's long tail) is swallowed, so a fling never skips the system.
 * Coming back up from the page below, a fling stops at the system too.
 */
export function createWheelGate() {
  let last = Number.NEGATIVE_INFINITY;
  let start = 0;
  let travel = 0;
  let lockedAt = -1;
  let size = 0;

  /** `y`: where the page is heading. `now` in ms. */
  return (dy: number, y: number, h: number, now: number): Verdict => {
    const turned = travel !== 0 && Math.sign(dy) !== Math.sign(travel);
    // a tail only ever gets weaker, so a stronger push after the glide is a new gesture
    const pushed = lockedAt >= 0 && now - lockedAt > 700 && Math.abs(dy) > Math.max(6, size * 1.3);
    if (now - last > QUIET || turned || pushed) {
      start = y;
      travel = 0;
      lockedAt = -1;
    }
    last = now;
    size = Math.abs(dy);
    travel += dy;
    if (lockedAt >= 0) return { pass: false };
    const go = (to: number) => {
      lockedAt = now;
      return { pass: false, to };
    };
    if (dy > 0 && start < h - ON && travel > h * TRIP) return go(h);
    if (dy < 0 && start > h + ON && y + dy <= h) return go(h);
    if (dy < 0 && start <= h + ON && start > ON && -travel > h * TRIP) return go(0);
    return { pass: true };
  };
}
