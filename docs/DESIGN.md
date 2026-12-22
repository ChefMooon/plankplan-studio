# PlankPlan Studio Design Guide

## Design intent

PlankPlan Studio is a precise, approachable planning tool for the woodshop. Its interface should make dimensions, stock choices, cut plans, and project progress easy to scan. The initial **Stock Mix** mark combines a blueprint-blue sheet panel with deep navy boards. The current interface exploration uses a blueprint-inspired blue system; broader interface choices remain open for review.

This guide records the initial design direction and shared controls. The application now includes both the Cutlist and project Design workspaces. The [dashboard concept](mockups/plankplan-studio-dashboard-concept.html) is a historical visual exploration. Product behavior and screen requirements remain in the [UI/UX specification](plankplan-studio-mvp-ui-ux-spec.md).

## Visual principles

- Put clarity of measurements, labels, warnings, and numeric results ahead of decoration.
- Use cool paper-like surfaces with deep blue text and borders; reserve blueprint blue for primary actions and selected states.
- Use blueprint blue and deep navy in the mark and interface. Natural wood tones belong in project material illustrations, not as the main UI color.
- Use wood texture or grain only as a restrained accent. Do not place texture behind tables, cut diagrams, or dense results.
- Use precise alignment and light grid cues to suggest layout and cutting work.
- Keep the dashboard welcoming and project-oriented, with two clear starting actions: Design and Cutlist.
- Show product maturity and the limits of each workflow clearly in text.

## Brand mark and iconography

The Design workspace tool icon inventory and authoring rules are documented in [`design-tool-icons.md`](design-tool-icons.md).

The initial app icon is the **Stock Mix** SVG, preserved as an editable, versioned source at [`src/assets/brand/stock-mix-v02.svg`](../src/assets/brand/stock-mix-v02.svg). It represents a sheet panel and two boards in a simple, flat geometric style. The original warm-color version remains preserved as [`v01`](../src/assets/brand/stock-mix-v01.svg). Generated PNG exports, their sizes, and the regeneration command are documented in [`brand-assets.md`](brand-assets.md).

- Use the mark in the app identity and browser favicon without adding a wordmark inside the artwork.
- Keep clear space around it and preserve its aspect ratio; do not add shadows, gradients, outlines, or recolor individual shapes in the source asset.
- The current SVG colors are blueprint blue `#276A91` and deep navy `#173B56`.
- Prefer one consistent line-icon style for interface actions. Adjacent labels make decorative icons; icon-only controls need accessible names.

### Iconography

Live specimen: [`docs/design-specimen.html#icons`](design-specimen.html#icons) (opens directly from disk with a light/dark toggle).

| Source | Count | Style / sizes | Licence | Where used | Why |
| --- | --- | --- | --- | --- | --- |
| `@phosphor-icons/react` v2.1.10 | 19 | Filled `256×256` paths, `regular` (16) and `bold` (`Check`, `DotsThree`, `Plus`); 12–22 px | MIT | Home dashboard, project cards, theme toggle, save status, Cutlist stock source and material lock | Unknown (primary UI icon library in code; no ADR records the choice) |
| `lucide-react` v1.21.0 | 1 (`ChevronDown`) | `24×24` stroke-width `2`; 13 px | ISC | Cut plan Board cuts and Cut order disclosure toggles (`CutPlan.tsx`) | Unknown (likely incidental mix alongside Phosphor) |
| `src/assets/design-tools/*.svg` | 14 | `24×24` outline, stroke-width `1.8`; 20 px | MIT (repo) | Design workspace left tool rail (`DesignToolIcon.tsx`) | Custom woodworking/CAD tool silhouettes (`docs/design-tool-icons.md`; `text.svg` and `dimensions.svg` are not yet listed there) |
| Inline component SVGs (`src/components/`) | 19 | `16×16`, `20×20`, `24×24` outlines, stroke-width `1.6`–`2.0`; 14–23 px | MIT (repo) | Material type toggle, Design panel tabs and view controls, project nav/info buttons, Cutlist/Select chevrons, rail collapse/scroll | Domain-specific glyphs (`MaterialTypeIcon`, Design views/panels) plus ad-hoc UI chevrons and nav icons |
| Text & Unicode glyphs | 12 | Font-rendered (10–62 px) | — | Cutlist warnings (`⚠`), add (`＋`), quick actions (`⋯`), reorder/scrub grip (`⠿`), stepper (`▲`/`▼`), select check (`✓`), rotated part (`↻`), empty/preview marks (`⌂`, `◇`), preview arrows (`←`/`→`) | Unknown (lightweight text shortcuts, but vary by OS/font) |
| App & brand assets (`src/assets/brand/`, `public/brand/`) | 1 SVG + 6 PNGs | Stock Mix v02 SVG (34/28 px topbar, favicon) + generated PNGs (180–1024 px, 1200×630 `og:image`) | MIT (repo) | Topbar, `index.html`, `public/site.webmanifest`, README/docs (`docs/brand-assets.md`) | Single vector source with generated raster exports |

Current inconsistencies flagged in the specimen:
- **Mixed libraries:** `lucide-react` is imported solely for `ChevronDown` in `CutPlan.tsx`.
- **Duplicate icons for one action:** six disclosure chevron implementations, two info icons (Phosphor `Info` vs `ProjectInfoButton`), two action-menu icons (`DotsThree` vs `⋯`), two add icons (`Plus` vs `＋`), two checkmarks (`Check` vs `✓`), and SVG vs text arrows (`←`/`→`).
- **One icon with two meanings:** `⠿` (`U+283F`) is used for both list drag-reorder handles and `NumberStepper` numeric scrubbing; Phosphor `Info` is used for both neutral info popovers and the legacy-data recovery notice.
- **Mismatched stroke weights:** custom SVGs span `1.6`, `1.7`, `1.8`, and `2.0`, while Phosphor mixes `regular` and `bold`.
- **Text/Unicode glyphs:** 12 glyphs render from font metrics rather than vector paths, including `⚠` (`U+26A0`), which can render as a colour emoji on some platforms.

## Color and themes

The application supports light, dark, and system themes. The semantic token values below document the blueprint direction; check the stylesheet for current implementation values.

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| `--color-canvas` | `#EFF4F7` | `#111C25` | Main page background |
| `--color-surface` | `#FBFDFE` | `#192834` | Cards, tables, and workspace surfaces |
| `--color-surface-raised` | `#F2F7FA` | `#223642` | Nested panels and raised surfaces |
| `--color-text` | `#1E3342` | `#EDF4F7` | Primary text |
| `--color-text-muted` | `#536B7A` | `#B5C4CC` | Supporting text |
| `--color-border` | `#D3E0E8` | `#3B515F` | Dividers and surface boundaries |
| `--color-brand` | `#276A91` | `#76C6E7` | Primary actions and selected emphasis |
| `--color-brand-strong` | `#174A6B` | `#A7DCF1` | Text links and stronger brand emphasis |
| `--color-brand-soft` | `#E5F0F6` | `#223E4D` | Selected or nested surfaces |
| `--color-logo-blue` | `#276A91` | `#276A91` | Blue shape in the Stock Mix mark |
| `--color-logo-navy` | `#173B56` | `#173B56` | Navy shapes in the Stock Mix mark |
| `--color-logo-backplate` | `#FFFFFF` | `#E5F0F6` | Optional clear tile behind the unchanged mark on dark surfaces |
| `--color-hero` | `#173B56` | `#0D2739` | High-contrast blueprint hero surface |
| `--color-on-brand` | `#FFFFFF` | `#102A3B` | Text and icons on brand actions |
| `--color-focus` | `#276A91` | `#9BDCF4` | Visible keyboard focus ring |
| `--color-success` | `#49634E` | `#8ECC9A` | Positive state with a textual label |
| `--color-warning` | `#936326` | `#F2C66D` | Caution state with a textual label |
| `--color-danger` | `#A33D32` | `#FF978D` | Error/destructive state with a textual label |

These are candidate values. Before production use, verify text, controls, focus indicators, and status colors against their actual backgrounds in both themes. Keep the Stock Mix SVG's colors unchanged; use the backplate token when the navy shapes need separation from a dark surface. Never communicate status through color alone.

### Implemented `--pp-*` tokens & contrast

Live specimen: [`docs/design-specimen.html#colours`](design-specimen.html#colours) (opens directly from disk with a light/dark toggle and live-computed WCAG 2.1 contrast ratios). Run `npm run design:check` to check font families, Phosphor/Lucide icon imports, design-tool SVGs, inline component SVGs, and `--pp-*` token values against `src/`.

The stylesheet (`src/index.css`) implements 18 `--pp-*` tokens rather than the candidate `--color-*` names above:

| Token | Light | Dark | Where used |
| --- | --- | --- | --- |
| `--pp-canvas` | `#eff4f7` | `#111a20` | Page background, Cutlist link text in dark mode |
| `--pp-surface` | `#fbfdfe` | `#1a2831` | Cards, panels, dialogs, popovers, tool rail, menus, secondary buttons |
| `--pp-raised` | `#f2f7fa` | `#22343e` | Nested panels, stock editors, settings rows, active segmented options |
| `--pp-text` | `#1e3342` | `#e4edf2` | Primary body copy, input values, active tab text |
| `--pp-muted` | `#536b7a` | `#a2b5c1` | Supporting copy, field labels, table headers, status text, inactive icons |
| `--pp-border` | `#d3e0e8` | `#344854` | Dividers, card outlines, input/button borders |
| `--pp-blue` | `#276a91` | `#80badb` | Primary buttons, links, active tab underline, accent strokes |
| `--pp-navy` | `#173b56` | `#c1d8e5` | Headings, brand text, secondary button text, active nav tabs |
| `--pp-input-bg` | `#fff` | `#192830` | Number stepper, select triggers, dark-mode inputs |
| `--pp-hover` | `#eaf3f8` | `#2b414e` | Button hover and theme-picker hover backgrounds |
| `--pp-soft-blue` | `#e5f0f6` | `#243a47` | Active tab, cost total card, dark cut-diagram stock fill |
| `--pp-grid` | `rgb(39 106 145 / 8%)` | `rgb(128 186 219 / 11%)` | Dark-mode viewport background grid lines |
| `--pp-warning-bg` | `#fff3d9` | `#49391f` | Warning banners, projection field badges |
| `--pp-warning-text` | `#694814` | `#f1d294` | Text inside warning banners and projection badges |
| `--pp-danger-bg` | `#fff8f7` | `#3b2829` | Destructive button background in dark mode and hover fills |
| `--pp-danger-border` | `#d9aaa5` | `#754a49` | Destructive button border |
| `--pp-danger` | `#8b332b` | `#f0a39a` | Field errors, delete/remove actions, delete confirm background |
| `--pp-focus` | `#173b56` | `#91c8e7` | Keyboard focus rings, drop markers, active segmented outline |

Current colour and contrast issues flagged in the specimen:
- **Delete confirm button in dark mode (corrected):** `ConfirmationDialog.tsx` applies `.primary.delete-confirm-button`, so `.dark .primary` overrides text colour to `--primary-foreground` (`#132b3a`) on `--pp-danger` (`#f0a39a`), giving `7.26:1` (passes AA `4.5:1`).
- **Dark-mode hard-coded failures:** Global `:focus-visible` outline (`#276a91`) on dark `--pp-surface` (`#1a2831`) is `2.56:1` and on `--pp-canvas` (`#111a20`) is `2.98:1` (fails UI `3.0:1`); `.planning-scope-error` (`#9c302b`) on dark `--pp-surface` is `2.06:1` (fails AA `4.5:1`); `.design-measurement-box label small` (`#a52f2f`) on dark `--pp-surface` is `2.19:1` and on `--pp-canvas` is `2.56:1` (fails AA `4.5:1`).
- **Rotation X/Y active buttons:** `#fff` on `#ee6666` (`3.12:1`) and `#3f9f60` (`3.31:1`) fail AA `4.5:1` in both themes (`Z` passes at `4.52:1`).
- **Border on surface (informational):** `--pp-border` on `--pp-surface` is `1.32:1` light / `1.58:1` dark. Decorative dividers are exempt; WCAG 3:1 applies only when a border is the sole visual boundary of an interactive control.
- **Undefined CSS variables (6):** `--color-surface` (`cutlist-manager.css:7, 32`), `--color-surface-raised` (`cutlist-manager.css:51`), `--color-text` (`cutlist-manager.css:31`), `--color-text-muted` (`cutlist-manager.css:44, 50`), `--pp-font` (`src/index.css:620`), and `--pp-surface-raised` (`src/index.css:837`). (`--color-border` *is* defined at `src/index.css:26`.)
- **Hard-coded & near-duplicate colours:** 105 unique hard-coded CSS colour literals (outside token declarations), 53 unique hex colours in TS/TSX, and 110 near-duplicate hex pairs (Euclidean RGB distance ≤ 10).
- **3D "Dado" annotation label:** Readable in the real app in both themes (`11.03:1`) because `DesignScene.tsx:145` sets `<color attach="background" args={['#edf3f5']} />` unconditionally. The specimen sample now renders on `#edf3f5` to match.

## Typography, spacing, and shape

- Use the app's Inter Variable sans-serif stack for controls, body copy, tables, measurements, and labels.
- A restrained editorial serif may be used for a short dashboard hero headline; do not use it for functional or numeric content.
- Align dimensions and costs consistently; use tabular numerals for dense measurement and currency columns where supported.
- Use the existing spacing scale where practical: 4, 8, 12, 16, 24, and 32 px.
- Use 8–12 px corner radii for cards and controls. Keep shadows subtle and use borders to define data groups.

### Font table

Live specimen: [`docs/design-specimen.html`](design-specimen.html) (opens directly from disk with a light/dark toggle).

| Role | Font | Weights | Fallback | Source and licence | Why |
| --- | --- | --- | --- | --- | --- |
| Display / hero | `Inter Variable` | 400 (`.hero h1` via Tailwind preflight), 650 (`.home-intro h1`) (variable 100–900) | `sans-serif` | `@fontsource-variable/inter` v5.2.8 (self-hosted npm), SIL OFL 1.1 | Unknown (ships in `src/index.css`; no ADR records the choice) |
| Headings (`--font-heading`) | `Inter Variable` | 400 (default via Tailwind preflight on `.panel h2`, `.planning-scope h2`, `.home-popover h2`), 650, 700, 750 (variable 100–900) | `sans-serif` | `@fontsource-variable/inter` v5.2.8 (self-hosted npm), SIL OFL 1.1 | Unknown (aliased to `--font-sans` in `src/index.css`) |
| Body, controls, and labels (`--font-sans`) | `Inter Variable` | 400, 500, 600, 650, 700 (variable 100–900) | `sans-serif` | `@fontsource-variable/inter` v5.2.8 (self-hosted npm), SIL OFL 1.1 | Clarity of controls, body copy, tables, measurements, and labels |
| Numeric / tabular (`tabular-nums`) | `Inter Variable` | 400, 600, 700 (variable 100–900) | `sans-serif` | `@fontsource-variable/inter` v5.2.8 (self-hosted npm), SIL OFL 1.1 | Aligns dimensions, counts, and currency columns |
| SVG diagram and 3D annotation labels | `Inter Variable` (inherited; `.design-annotation-label` references undefined `--pp-font`) | 400 | `sans-serif` | `@fontsource-variable/inter` v5.2.8 (self-hosted npm), SIL OFL 1.1 | Inherits the app sans stack for cut diagrams and viewport annotations |
| 3D move-axis gizmo badge (`.design-move-axis-label`) | `Inter` (unloaded; silently falls back to system `sans-serif` unless locally installed) | 700 | `sans-serif` | Unloaded (`@fontsource-variable/inter` registers `Inter Variable` only); fallback is system default | Unknown (likely unintended family-name mismatch in `src/index.css`) |
| Editorial serif (optional hero) | None (not loaded in code) | — | — | — | Mentioned above as optional; not implemented |
| Monospace / code | None (not loaded in code) | — | — | — | Not used in the app |

## Layout and responsive behavior

- The dashboard puts the project promise and primary action first, then the Design/Cutlist entry cards, then recent projects.
- Within a project, Design and Cutlist are peer navigation destinations under one project identity.
- Use a centered content area near 1160 px with fluid page gutters; let cards collapse to one column on phone widths.
- Keep tables and diagrams readable at narrow widths; use the defined card-style parts fallback and prevent page-level horizontal overflow.
- The project Design viewport is an interactive modeling canvas; the standalone dashboard preview is illustrative.

## Components and interaction states

- Follow the React, Tailwind, and shadcn/Radix conventions already in the repository. Use semantic design tokens rather than introducing one-off brand colors in components.
- Primary buttons use blueprint blue with clear text contrast. Secondary actions use quiet surfaces and a visible boundary.
- Preserve visible focus, keyboard operation, disabled and pressed states, and reduced-motion behavior.
- Keep focus predictable when switching project areas or returning to the dashboard.
- Keep status and availability labels explicit and consistent with the current workflow.

### Shared controls

Reuse the following controls when adding matching interactions. Their source modules define the current API; global styles live in `src/index.css`.

| Component | Use | Existing consumers |
| --- | --- | --- |
| [`SegmentedControl`](../src/components/ui/segmented-control.tsx) | A compact group of mutually exclusive choices, with text, optional icons, or `iconOnly` presentation | Cutlist Preset/Custom stock source; Design camera view, projection, rotation axis, and rectangle drawing plane; Design projection review per-field "Keep manual" / "Use design" choice (`DesignProjectionReview.tsx`); System/Light/Dark theme picker |
| [`MaterialTypeToggle`](../src/components/cutlist/MaterialTypeToggle.tsx) | Icon-only linear/sheet choices with a visible group legend and an optional locked state | Part type, new material creation, and existing material type |
| [`MaterialTypeIcon`](../src/components/cutlist/MaterialTypeIcon.tsx) | Matching SVG artwork for a long board and a broad, thin sheet | Material type choices across the Cutlist editor |
| [`ProjectInfoButton`](../src/components/ProjectInfoButton.tsx) | Consistent SVG info icon, tooltip, and accessible trigger for the shared Project Info dialog | Project navigation in Cutlist and the Design navigation portal |
| [`NumberStepper`](../src/components/ui/number-stepper.tsx) | Numeric input with increment/decrement buttons, arrow-key stepping, and vertical drag grip (8 px per step). Shift or Page Up/Down gives ten steps. Alt, Ctrl or Cmd gives a tenth where supported, with `fineStep` overrides in display units or legacy step multiples for precision limits. The stepped mode (`step`, `min`, `max`, `emptyStepFrom`, `onStep(next)`) delegates step, clamp, and blank rules to `stepValue`, while legacy mode (`onStep(steps)`, omitting `step`) remains for dimension fields | Tax rate and custom cross-section (stepped mode); Cutlist dimension fields via `dimensionProps` (legacy mode). Count fields wrap it with `CountField` |

- `SegmentedControl` is controlled through `value`, `onValueChange`, and `options`. Each option has a unique `value`, a text `label`, an optional `icon`, and an optional `disabled` state. Supply an accessible group name with `aria-label`; use `aria-describedby` for supporting explanations. An option's optional `ariaLabel` expands short visible labels, such as X to “Rotate around X axis.”
- Keep one selected value. The shared radio-group behavior provides arrow-key selection, a single tab stop, and disabled-option handling. Use this pattern for choosing a value; use tabs for switching associated content panels and buttons for independent actions.
- Options may declare `keyShortcuts` to expose existing shortcuts through `aria-keyshortcuts`; the owning workspace implements the shortcut behavior. Preserve X/Y/Z drawing-plane shortcuts and allow Space to activate focused radios without invoking the workspace's Select-tool shortcut.
- Icon-only choices retain their text labels for assistive technology and expose tooltips. Reuse the material icons with `currentColor` instead of drawing separate variants for each screen or state.
- Locked material types remain readable: preserve the selected icon, show the dashed boundary and lock indicator, and retain the keyboard-accessible explanation that material type is fixed after stock is added.
- Selection styles use `aria-checked`, so tooltip state attributes cannot overwrite their visual state. Preserve visible keyboard focus and forced-colors selection cues.
- Scope toolbar and form button styles to their intended elements rather than all descendant buttons. Check rendered widths inside fixed grid columns: the material toggle is 86px wide by default and 74px in compact part rows, with 36px-tall buttons. Keep a visible gap before adjacent fields and verify narrow layouts.
- Stock prices use direct decimal text entry because prices must not be inferred from stepping. The label identifies the material, stock, currency, and price unit. A blank price is “Price unknown”; an explicit zero is “Zero entered”. Both explain that only owned quantity can be used without a positive price. Changes stay local while editing and commit on Enter or blur; Escape restores the committed value. Accept only ASCII digits with an optional decimal point and at most two fractional digits, including `.5` and `1.`. Empty input removes the saved price. Invalid input stays visible for correction and is never saved.
- Cutlist part quantity, owned quantity, and purchase limit use `CountField` with `NumberStepper` controls. Counts accept ASCII digits only and must be safe integers from 1–10000 for part quantity, or 0–10000 for stock counts. A blank purchase limit means no limit and is removed from the saved object. Invalid typed drafts remain visible, show a field-associated error on blur, Enter, or step, and never update the project. Valid drafts stay local until commit; stepping commits the stepped value directly. Escape restores the latest committed value, and pending text explains that planning still uses that committed value. Count labels include row positions and names so repeated names remain distinguishable.
- Currency relabels stay local until confirmed. Show the proposed code in the existing select, then place a polite inline prompt after its field with Cancel before the explicit confirmation action. Describe the prompt from its action group, preserve trigger focus after resolution, and dismiss without writing when the committed code is selected again. A confirmed relabel changes the currency code only; it never converts saved amounts.
- CSV export is available only when the selected planning scope has a verified plan with at least one board cut or sheet placement. Keep the native export button disabled otherwise, and describe the reason in visible text associated with the button. Always state the committed project currency and that buy costs are in cents.
- A linear stock basis change with a saved price, including zero, stays local until confirmed. Show the proposed basis in the existing select, then place a polite inline prompt after its field with Cancel before “Change and clear”. Confirming changes the basis and removes the old price together; cancelling preserves both. A missing price permits an immediate basis change, and sheet pricing stays locked.

## Voice and accessibility

Use concise, practical language that helps people act in the shop. Prefer specific action labels (“Start a cutlist project”) over generic labels (“Continue”). Use semantic headings and landmarks, accessible names, visible keyboard focus, and non-color status cues. Verify contrast and keyboard behavior during implementation; this guide does not assert a completed accessibility audit.

## Review checklist

- Does the interface use the blue Stock Mix identity with a restrained blueprint-blue palette?
- Are dimensions, quantities, costs, and cut results easier to scan than decorative elements?
- Do the home page and project areas make Design and Cutlist roles clear, including the standalone preview boundary?
- Are focus, keyboard operation, status labels, reduced motion, and narrow layouts handled?
- Have actual color contrast and rendered layouts been checked at the target sizes?
