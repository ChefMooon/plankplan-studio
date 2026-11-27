# Static SPA deployed to Cloudflare Pages from main

**Status:** Accepted

## Context

With no backend (see [0001](0001-local-only-storage-no-backend.md)), the app is a set of static files. The MVP plan states "Static single-page app hosted on Cloudflare".

## Decision

Ship the app as a client-rendered single-page application built by Vite into `dist/`. Host it on Cloudflare Pages, which builds and deploys automatically on every push to `main`. `public/_redirects` (`/* /index.html 200`) serves `index.html` for all paths so TanStack Router deep links work on reload. There is no separate release pipeline.

The steps and dashboard settings are in `docs/HOW-TO-DEPLOY.md`.

## Consequences

- Releasing is just pushing to `main`; rollback is done from the Cloudflare dashboard.
- Nothing blocks a bad push. There is no CI in the repository, so tests, lint and the build are run locally before pushing.
- Hosting settings (build command, output directory, Node version) live in Cloudflare, not in code, and are documented by hand.
- Routing must stay client-side. Server rendering, API routes or edge functions would need a new decision.
- Hosting logs are outside the repository; `PRIVACY.md` notes this.
