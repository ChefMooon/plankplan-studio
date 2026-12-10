# Changelog

Notable changes will be recorded here. Entries describe user-visible changes; the Git history contains implementation details. The project has no tagged release documented here yet.

## Unreleased

### Changed

- Linear and sheet cut planning now use published `@chefmooon/cutlist-core` 0.1.0 for optimization and independent plan verification. Clean checkouts install the package with `npm ci`.

## 2026-12-09

### Changed

- Cut planning now accounts for shared owned stock and purchase limits across materials that use the same stock identity, and verifies pool usage at the project level.
- CSV cut rows now come from the shared core formatter while retaining app-specific cutlist names and labels for unspecified generic stock.

## 2026-12-08

### Added

- Local project management, JSON backup and restore, and imperial or metric measurements.
- Linear and sheet cut planning, multiple cutlists per project, mixed-material projects, stock and price settings, diagrams, shopping lists, costs, offcuts, CSV export, and browser print / Save as PDF.
- A project-based 3D Design workspace with modeling tools, text and dimension annotations, reusable components, and reviewed updates to Cutlist. **Design is beta:** bugs, limitations, and further improvements are expected.
- Light, dark, and system themes and responsive project and cutlist layouts.

### Known limitations

- Projects are stored in the browser on the current device; accounts and cloud sync are not available.
- The standalone Design preview does not create or save a project. The 3D workspace has bounded modeling capabilities and incomplete release verification. See the [workspace guide](docs/plankplan-studio-3d-workspace-guide.md).
