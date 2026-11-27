# Local-only storage with no backend

**Status:** Accepted

## Context

The MVP plan (`docs/plankplan-studio-mvp.md`) scopes the product to local projects, manually entered prices, JSON and CSV export, and browser print-to-PDF, with "no MVP backend". Accounts and cloud sync are a later horizon (Phase 3 in `docs/plankplan-studio-roadmap.md`), and the cloud design is specified separately in `docs/plankplan-studio-data-persistence-contract.md`.

## Decision

Projects live only in the user's browser. They are stored in IndexedDB behind the `ProjectRepository` interface (`src/lib/planner/repository.ts`), with the namespace fixed to `local`. The app makes no network calls for user data and has no analytics (see `PRIVACY.md`). Users move data between devices with JSON export and import.

Planning logic, validation, serialization and design commands stay pure and framework-free in `src/lib/planner/`, so they can run against another storage backend later.

## Consequences

- No server to run, secure or pay for, and project data never leaves the device.
- No cross-device sync, sharing links or account recovery. Clearing browser data loses projects unless the user exported them.
- Saves use optimistic concurrency per project; a conflict between tabs asks the user to reload, with no merge.
- Adding cloud sync later means adding a repository implementation and an account namespace, not rewriting the planner. The cloud contract in the persistence document is future requirements, not current behavior.
- Server code must not be added to this repository without a new decision and a distinct server-side area (see `AGENTS.md`).
