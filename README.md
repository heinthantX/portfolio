# Hein Thant — portfolio

Personal site of a full-stack & DevOps engineer. Next.js 16 (App Router, Cache Components), React Three Fiber, Lenis, Velite (MDX), Tailwind, shadcn/ui.

The home hero is a live system: your cursor stirs the name, which is made of particles, and one scroll turns it into a small simulated product (phone, API, pods, database). Five tabs explain its layers, and visitors can break it: kill a pod, spike the traffic, drop the index. Every route also has a light ambient 3D background. Dark and light mode follow the OS on first visit, and the 3D scenes change their mood with the theme.

## Run

```bash
pnpm install
pnpm dev            # http://localhost:3000
docker compose up   # production build (standalone, non-root, healthcheck)
```

Demo: [`public/media/demo.mp4`](public/media/demo.mp4) (29 s walkthrough; regenerate with `BASE_URL=… node scripts/demo-video.mjs`).

## Deploy

Not deployed yet. Two easy options:

- **Vercel**: import the repo, set the env vars below, done. No extra config needed.
- **Docker on any host**: `docker build -t portfolio .` then `docker run -p 3000:3000 --env-file .env portfolio`. The image is a Next.js standalone build (~360 MB), runs as a non-root user and has a healthcheck. Put it behind a reverse proxy that sets `X-Real-IP` so the contact rate limit sees the visitor IP.

## Environment

Copy `.env.example` to `.env.local` and fill in the values. All of them are optional in dev.

| Name | Used for |
|---|---|
| `RESEND_API_KEY` | Contact form delivery through the Resend HTTP API |
| `CONTACT_TO_EMAIL` | Inbox that receives contact messages |
| `CONTACT_FROM_EMAIL` | Verified sender, e.g. `Portfolio <contact@yourdomain.com>` |
| `NEXT_PUBLIC_SITE_URL` | Canonical origin for metadata, sitemap and RSS |

Without `RESEND_API_KEY` + `CONTACT_TO_EMAIL`, the form only logs the message length in dev. In production it fails closed and shows the visitor a direct mailto link.

## Architecture

```mermaid
flowchart LR
  MDX[content/*.mdx] -->|velite build| Velite[.velite typed data]
  Profile[src/content/profile.ts + zod] --> Pages
  Velite --> Pages[App Router pages<br/>work · notes · resume · uses · contact]
  Pages --> SEO[metadata · OG image · sitemap · RSS · JSON-LD]
  Pages --> Hero[live-system<br/>WebGL particles + queue model]
  Pages --> Ambient[ambient-scene<br/>per-route background]
  Contact[contact form] -->|Server Action + zod + rate limit| Send[send.ts]
  Send -->|fetch| Resend[(Resend API)]
```

- `src/features/live-system`: hero. `model.ts` is a small queueing model (load, pods, index), `engine.ts` runs it and draws it on one raw WebGL canvas, `views.ts` holds the text and controls of the five tabs, `stops.ts` decides where a scroll stops. Drawing pauses when the hero is off-screen or the tab is hidden.
- `src/features/home-stream`: the packet stream behind the rest of the home page.
- `src/features/signal-scene`: the 404 scene, plus shader parts the stream shares.
- `src/features/ambient-scene`: route backgrounds, masked behind the content column so text stays readable.
- `src/features/contact`: Server Action, zod validation, in-memory rate limit (keyed by `x-real-ip`, else the last `x-forwarded-for` hop).
- Scroll reveals use an IntersectionObserver and the Web Animations API; heading words use CSS view timelines. Smooth scroll is Lenis, with wheel deltas capped for high-sensitivity mice.
- Security headers (nosniff, frame-ancestors none, HSTS, …) live in `next.config.ts`.

## Scripts

| Script | What it does |
|---|---|
| `pnpm lint` / `pnpm format` | Biome check / fix |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm test` | Vitest units |
| `pnpm e2e` | Playwright e2e + axe on :3100 (run `pnpm build` first) |
| `pnpm lhci` | Lighthouse CI budgets on :3200 |
| `pnpm resume:pdf` | Regenerate `public/resume.pdf` from `/resume` (needs a running server) |
| `pnpm hero:poster` | Regenerate the no-WebGL hero posters (needs a running server) |

See `docs/EDITING.md` to change content and `content/TODO-CONFIRM.md` for copy that still needs the owner's sign-off. Design decisions are in `docs/design/DECISIONS.md`.

## Known limitations

- The rate limit is per process (in memory). Use a shared store (e.g. Redis) when running more than one instance.
