import { LINES, WEB, WEB_X, Y } from "./geometry";
import type { Hit } from "./hit";
import type { Query } from "./log";
import { clamp } from "./math";
import type { Model } from "./model";

/** What a press on a screen asks the API for, and the number of the order it opens. */
export interface Press {
  query: Query;
  order?: number;
}

/**
 * The part of the drawn screen under the pointer decides: the top bar refreshes the orders, the
 * side menu opens the profile, the cards and the phone's picture the products, a line of text that
 * order, and the button places a new one. No gaps between them, so a finger always hits something.
 */
export function press(m: Model, h: Hit): Press {
  const phone = h.kind === "phone";
  const up = h.y - Y.ui;
  if (up > 0.9) return { query: "list" };
  if (!phone && h.x < WEB_X - 1.15) return { query: "me" };
  if (up > (phone ? 0.16 : 0)) return { query: "products" };
  if (phone ? up < -0.5 : up < -0.9 && h.x > WEB.x - 0.55) return { query: "insert" };
  // the lines are the newest confirmed orders, so the visitor finds their own there
  const { top, step, count } = LINES[phone ? 0 : 1];
  const line = clamp(Math.round((top - up) / step), 0, count - 1);
  const made = m.orders.filter((o) => o.state === "confirmed").reverse();
  return { query: "order", order: made[line]?.n ?? 1041 - line };
}

/** What a click there does, in words. */
export function pressHint({ query, order }: Press) {
  if (query === "order") return `click to open order #${order}`;
  if (query === "list") return "click to refresh the orders";
  if (query === "me") return "click to open your profile";
  return query === "products" ? "click to see the products" : "click to place an order";
}
