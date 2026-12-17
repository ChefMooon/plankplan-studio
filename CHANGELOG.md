# Changelog

Notable changes will be recorded here. Entries describe user-visible changes; the Git history contains implementation details. The project has no tagged release documented here yet.

## Unreleased

### Changed

- CSV exports now label the fifth column with the project's currency and cents (for example, `Buy cost (CAD cents)`); cost cells and column positions are unchanged. Export is disabled with a visible explanation until the selected scope has verified cuts.
- Project currency changes now require confirmation and relabel prices without converting saved amounts.
- Stock prices now use direct decimal entry with exact cent validation; blank, explicit zero, and committed prices remain distinct.
- Changing a priced linear stock's price basis now requires confirmation and clears the old rate; unpriced stock can change basis immediately.
- Cutlist conflicts now keep edits available for export and require confirmation before replacing them with the saved copy.
- Linear and sheet cut planning now use published `@chefmooon/cutlist-core` 0.1.0 for optimization and independent plan verification. Clean checkouts install the package with `npm ci`.
- Design shape dimensions now identify their shared copy count, label base measurements, and mark instance-scaled dimensions.

### Fixed

- Invalid saved stock dimensions now identify each affected stock and block planning until corrected; JSON backups remain available. JSON imports identify the invalid dimension path. Board-foot pricing requires positive actual width and thickness.

- Part quantity, owned quantity, and purchase limit now preserve invalid count drafts for correction instead of coercing or saving them; valid counts remain within model limits.
- Failed JSON backups now show inline feedback and can be retried without losing unsaved edits.
- Clearing a stock price, purchase limit, or tax rate now saves cleanly and remains absent in JSON backups, while explicit zero values are preserved.
- Design Entity Info now syncs the name field after undo and redo, preserving redo history when the restored name field is blurred.
- Exact-value transforms are disabled for locked Design selections, preventing transform values from changing a shared definition's dimensions.
- Removing one child row of a split component in the Design projection review no longer deletes the sibling's retained cutlist part or excludes its instances.
- Repeat Design projection reviews skip unchanged active links, and redundant no-op applies no longer overwrite project history (showing `"Nothing to save."` instead).
- Design projection review now shows current and proposed values for every changed field, lets users keep or apply individual manual differences per field (defaulting manual-only differences to `"Use design"`), and relabels `"Keep manual values"` to `"Keep row unchanged"` with helper text.
- Sheet stock-fit previews in the Design projection review now deduct `2 × trim` from both stock length and width (matching the optimizer's four-sided trim rule).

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
