# To confirm before going live

Everything marked `[MOCK]` or `[CONFIRM]` in one list. Edit `src/content/profile.ts` for profile items and the MDX files for projects and notes. See `docs/EDITING.md` for how.

## Profile (`src/content/profile.ts`)

- [x] **Location**: "Thailand (UTC+7)".
- [ ] **Hero tab text** (`src/features/live-system/views.ts`): a title, a lead and points for each of the five tabs. Reword to match real work.
- [ ] **Tagline**: "From the interface to the infrastructure." [MOCK]
- [ ] **Bio**: the two paragraphs are a draft. Reword in your own voice.
- [ ] **Availability**: "Open to full-stack and platform roles." [MOCK]. Set `open: false` to show a grey dot.
- [x] **Email, GitHub, LinkedIn, experience**: real since 2026-12-24.

## Projects (`content/work/`)

The first four have `mock: true`. They show up in `pnpm dev` with a "Sample" badge and are **hidden in production builds**.

- [ ] `realtime-order-tracker.mdx`: replace with a real project or delete.
- [ ] `offline-field-notes.mdx`: replace or delete.
- [ ] `link-shortener-analytics.mdx`: replace or delete.
- [ ] `zero-downtime-deploy-pipeline.mdx`: replace or delete.
- [x] `justym`, `class-map`, `cgc-learn`, `epic-uni` and `mm-fonts-hub` are real (`mock: false`).
- [ ] `this-portfolio.mdx` is real (`mock: false`). Read it once and adjust the wording.
- [ ] `hti-tike.mdx` is real (`mock: false`). Read it once and adjust the wording.
- [ ] `night-sky.mdx` is real (`mock: false`). Read it once and adjust the wording.

## Notes (`content/notes/`)

All six are `mock: true` drafts, hidden in production.

- [ ] `offline-first-sync.mdx`
- [ ] `rbac-hard-to-misuse.mdx`
- [ ] `k6-load-testing.mdx`
- [ ] `zero-downtime-postgres-migrations.mdx`
- [ ] `small-team-kubernetes.mdx`
- [ ] `scroll-driven-3d-hero.mdx`: describes a scroll-driven hero this site no longer has. Rewrite it for the live system, or delete it.

## Services

- [ ] **Email delivery** for the contact form: Resend is wired in `src/features/contact/send.ts`. Add `RESEND_API_KEY`, `CONTACT_TO_EMAIL` and (after verifying your domain in Resend) `CONTACT_FROM_EMAIL` to the host's env. Without them, production shows visitors a mailto link instead.
- [x] **Site URL**: `NEXT_PUBLIC_SITE_URL` is set on Vercel, the live sitemap uses the right address.
- [x] **Hosting**: live on Vercel, https://heinthantx.vercel.app. A push to `main` deploys.
- [ ] **Burmese locale** (stretch): wanted or not?

