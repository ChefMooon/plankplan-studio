---
name: release-site
description: 'Release the PlankPlan Studio website: preflight, changelog, checks, dev preview, go-live on main and live verification. Use when the owner asks to release, ship or publish the site.'
---

# Release the Site

Take a dated release from `dev` to the live site. Pushing `main` deploys
production, so `main` is only touched at step 7, after the owner says yes.
[`AGENTS.md`](../../../AGENTS.md) and the
[deployment guide](../../../docs/HOW-TO-DEPLOY.md) still apply.

Commands are written for a POSIX shell (Git Bash on Windows).

## When to Use

Use this skill when the owner asks to release the website.

Owner decisions (2026-12-07):

- Releases are dated and have no version numbers. Do not change the `version`
  in `package.json`.
- No tags and no GitHub releases.
- Release notes are the dated entry in
  [`CHANGELOG.md`](../../../CHANGELOG.md) only. Do not add a blog page or other
  release-notes page.

## Workflow

### 1. Preflight (read-only)

Report the results and stop on anything unexpected.

- `git fetch origin`, then `git status` (the tree must be clean).
- Compare `main`, `dev`, `origin/main` and `origin/dev`, for example with
  `git rev-list --left-right --count A...B`.
  `git merge-base --is-ancestor origin/main dev` must succeed, or the go-live
  fast-forward will fail.
- List unpushed commits (`git log origin/dev..dev`,
  `git log origin/main..main`) and ask before including them.
- Find the last release. There are no tags, so use the newest release commit
  that reached `main`:

  ```sh
  git log origin/main -1 --grep="^chore(release): release " --format=%h
  ```

  If it prints nothing, the last release is `652e799`, which the owner released
  by hand on 2026-12-07. If a release was rolled back, its commit still
  matches; ask the owner which commit to start from.
- Read every commit since then (`git log <sha>..dev`), including the diff where
  the subject is unclear. Every user-visible change must be in the changelog,
  whatever its type (`fix`, `refactor`, `style`, `chore` and others count).
  This includes changes already pushed to `main` outside a release. If there is
  no user-visible change, ask the owner whether to release at all.

### 2. Changelog approval

Draft the entry in the format of [`CHANGELOG.md`](../../../CHANGELOG.md). Show
the full text and get the owner's approval before saving.

- The heading is `## YYYY-MM-DD`, using the date of the release.
- A second release on the same date is `## YYYY-MM-DD (2)`, then `(3)` and so
  on. Newer entries go above older ones.
- Complete the existing `## Unreleased` section and change its heading to the
  dated one. Do not add a second entry for the same release, and do not leave
  an empty `## Unreleased` section behind.
- For the first release made with this skill: the `## Unreleased` section may
  describe features that were already live at `652e799`. Point this out and let
  the owner decide how to record them.

### 3. Checks

Switch to `dev`; never prepare on `main`. Save the approved changelog entry,
then run all of these:

```sh
npm run test
npm run lint
npm run build
npm run brand:check
```

The tests need a Node version that jsdom supports: 22.22.2 or newer in 22.x, or
24.15 or newer (check with `node -v`). Run `npm install` first if dependencies
are missing or `package-lock.json` changed.

Stop on any failure. No CI runs these before a deploy. Afterwards, check
`git status`: if a check or build changed a file, tell the owner and do not
include it without approval.

### 4. Commit

Stage by file name (`CHANGELOG.md` and any approved fix) and commit with
exactly one of these messages, matching the changelog heading:

```text
chore(release): release YYYY-MM-DD
chore(release): release YYYY-MM-DD (2)
```

Step 1 of the next release searches for this message, so do not reword it.

### 5. Push `dev`

```sh
git push origin dev
```

The owner's release request covers this push, not `main`.

### 6. Preview

Wait for a successful "Cloudflare Pages" check on the pushed SHA:

```sh
gh api "repos/{owner}/{repo}/commits/<sha>/check-runs?filter=all"
```

- Look for a run with `status` `completed` and `conclusion` `success` whose
  summary has a "Branch Preview URL" of
  <https://dev.plankplan-studio.pages.dev>.
- Each deployment can also leave an `in_progress` run that never completes. Do
  not wait for every run to finish.
- The summary also gives a "Preview URL" for this exact deployment
  (`https://<id>.plankplan-studio.pages.dev`). The branch URL must serve the
  same page:

  ```sh
  curl -sf https://<id>.plankplan-studio.pages.dev/ | sha256sum
  curl -sf https://dev.plankplan-studio.pages.dev/ | sha256sum
  ```

- Every path returns 200 because of the SPA fallback in `public/_redirects`, so
  a 200 alone proves nothing. Open the preview in a browser and check that each
  changelog item that can be seen is there.

If the check fails, or the preview is missing or old, tell the owner and do not
go live.

Give the owner the preview link and the full changelog entry, and ask for a
check on a phone and a decision to go live. The preview is a separate origin,
so projects saved on the live site do not appear there; import a JSON backup to
test with real data. If anything changes, repeat steps 3 to 6 (a changelog or
fix commit on top is fine; the release commit stays in the history).

### 7. Go live

Only on the owner's explicit yes. Fetch again; if `origin/dev` is no longer the
approved SHA, or `origin/main` has moved, stop and report. Then:

```sh
git switch main
git merge --ff-only origin/main
git merge --ff-only origin/dev
git push origin main
```

If a fast-forward or the push fails, stop. Do not force or create a merge
commit.

### 8. Verify live

- A production "Cloudflare Pages" check on the `main` SHA succeeds. The same
  SHA already carries the successful `dev` preview run, so wait for a new run,
  started after the `main` push, whose summary has no "Branch Preview URL".
  Use `filter=all` as in step 6.
- `https://plankplan-studio.pages.dev/` serves the same page as that run's
  "Preview URL" (compare with `sha256sum` as in step 6).
- The script named in that page (`/assets/index-<hash>.js`) returns 200 with a
  JavaScript content type, not the HTML fallback.
- `/`, `/projects` and `/site.webmanifest` return 200.
- In a browser, a visible change from the changelog entry is on the live site.
- After `git fetch origin`,
  `git rev-list --left-right --count origin/main...origin/dev` prints `0 0`.

Report the release date, the SHA and each result. Switch back to the branch the
owner was on.

## Rollback

Only with the owner's approval. Either roll back to a previous successful
deployment from the project's Deployments list in the Cloudflare dashboard, or
`git revert` the faulty commit or commits on `main` and push. The faulty change
is usually not the release commit itself, which may hold only the changelog.

A dashboard rollback leaves `main` unchanged, so the next push to `main`
deploys the fault again. After a revert, bring `dev` up to date with `main`
before further work.

Projects are stored in each user's browser. If the release changed how they are
stored, tell the owner before rolling back, because older code may not read
data that the newer code saved.
