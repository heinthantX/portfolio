---
feature: live-system-log
status: verified 2026-12-27
touches: src/features/live-system/log.ts, src/features/live-system/traffic.ts, src/features/live-system/log-view.ts, src/features/live-system/Console.tsx, e2e/log.spec.ts
parts: live-system.md
updated: 2026-12-27
---
# Requests and log of the live system

Every dot in the hero is a request with a path, a pod, a status and a duration, and every one writes a log line. They are 1 in 16 of the simulated requests (1 in 180 in a spike); the others are only counted. All of it is simulated, and the page says so. Decision: `docs/design/DECISIONS.md` D28.

## Rows
| Input | Result |
|---|---|
| Click a dot or a log line | The log opens on it: status, request id, pod, timing, body, response |
| Drop the index | Only the order lists get slow, and each one writes a Postgres slow-query line |
| Send a bad request | 422, and the answer names the wrong field |
| A viewer places an order | 403. A viewer can still read |
| 14 requests at once | 429 with `retry-after`, then the app sends the rest again by itself |
| Too much load | 503. The visitor's own orders are sent again with the same key until they are confirmed; what they only wanted to read is given up after three tries |
| Order while offline | One order with one idempotency key, sent once after reconnecting |
| Kill a pod | Killing, Scheduled, Pulled, Started, Ready, with full pod names |
| Scroll the log up, or walk it with the keyboard | It stands still and counts the new lines; at the end it goes on |
| The open request leaves the list | Its details stay open |
| `Esc` | Closes the log; the focus goes back to where it was opened |

## State
- **Log:** `log.ts` keeps the last 200 lines. A request writes one line, when its answer leaves the server. The header says which share is shown.
- **Request:** `traffic.ts` gives it a path, a pod, a body and a duration. A cache hit turns back at Redis and never reaches the database.
- **Console:** closed it shows four quiet lines (one on phones). Open it is docked under the system on a wide window, and a sheet from the bottom on phones and windows under 560 px high.
- **Trace:** the overview's bars show one real request from the log, whose line is white and whose dot has a halo. It changes at most every 1.2 s, and stays 3.5 s on an order of the visitor.
- **Filters:** All, Errors, API, Kubernetes, Postgres.

## Rules
- `log-view.ts` writes the log into the page 4 times a second, by appending rows. React only renders the frame (`Console.tsx`).
- The log stands still for 1.5 s after the mouse moved over it, and while a finger touches it. A mouse that only rests there does not stop it.
- A dot under the pointer slows down, so it can be clicked. On touch, a pod or a screen under the finger wins over a dot.
- Selectors in `Console.module.css` go through a local class. Turbopack refuses a bare `[data-…]` there, and only the build shows it, not the tests.

## Limits
- With details open, long lines in the list are cut.
- On a phone held sideways with a very small screen (568×320) the newest line is partly cut off on the Interface tab.
