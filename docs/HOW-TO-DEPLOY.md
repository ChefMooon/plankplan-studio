# How to Deploy PlankPlan Studio

PlankPlan Studio is a static single-page application (SPA). There is no backend. Releasing means pushing to `main`: Cloudflare Pages builds the site and deploys it automatically.

## Release flow

To release, follow the [release-site skill](../.github/skills/release-site/SKILL.md): prepare on `dev`, check the dev preview, then fast-forward `main` after the owner's explicit yes.

1. Push `main`.
2. Cloudflare Pages detects the push, runs the build, and publishes `dist/`.
3. The site is live at `https://plankplan-studio.pages.dev/`.

There is no CI workflow in this repository. Cloudflare's Git integration is the only automation.

## Before pushing to `main`

Nothing blocks a bad push, so run the checks locally first:

```
npm run check:deps
npm run test
npm run lint
npm run build
```

Before fast-forwarding `dev` to `main`, `@chefmooon/cutlist-core` must be a published registry semver range in `package.json`. Never merge a local link or tarball dependency; until the package is published, install it locally with `--no-save`.

`npm run preview` serves the production bundle locally if you want to inspect it.

For a user-visible release, also update `CHANGELOG.md` (change the `## Unreleased` heading to a dated one; releases have no version numbers).

## Cloudflare Pages settings

These settings live in the Cloudflare dashboard, not in the repository. If the project is ever recreated, set:

| Setting | Value |
|---|---|
| Production branch | `main` |
| Framework preset | None, or Vite |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Node.js version | A version Vite 8 supports (set `NODE_VERSION`; the repository does not pin one) |

## SPA routing

All routes are client-side (TanStack Router). `public/_redirects` contains `/* /index.html 200`, which Cloudflare Pages uses to serve `index.html` for any path, so deep links such as `/projects/<id>/cutlist` work on reload.

## Rolling back

In the Cloudflare Pages dashboard, open the project's Deployments list and roll back to an earlier successful deployment. To fix forward instead, revert the commit on `main` and push.

## Preview deployments

Cloudflare Pages can also build other branches and pull requests as preview deployments, depending on the project's branch deployment setting. Check the dashboard for the current configuration.

## Known gaps

- No CI runs tests, lint or the build before a deploy; a failing build only shows up in Cloudflare.
- The Node version is not pinned in the repository (no `.nvmrc`, `.node-version` or `engines` field).
- Cloudflare settings are not recorded as code; the table above must be kept in sync by hand.
- PRIVACY.md notes that the hosting configuration is outside the repository, including any hosting logs.
