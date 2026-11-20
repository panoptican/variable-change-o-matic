# UI hierarchy proposal: Variable Change-o-Matic

Status: phases 1 and 2 done (2026-11-10). Phase 3 waited on decisions 2–4; Jason answered them on 2026-11-19 (see "Decisions for you"). Phase 3 built on 2026-11-20 on branch `308/phase-3`, on top of the #137 product calls; not yet checked in Figma. Where it departs from this proposal, see "Phase 3 as built" at the end.
Phase 2 note: the confirmation dialog stays plain DOM, restyled to match the library, so its focus-safety tests keep running. Moving it to the library `Modal` needs a DOM test setup and belongs with phase 3's copy changes.
Kept outside `specs/` because it is a proposal, not a spec.

## The short version

The plugin asks you to do one thing: choose a variable to keep, choose the ones to fold into it, and merge. Right now the UI shows every fact at the same volume. Labels, names, counts and buttons are all 11–12px. Grey and semibold carry the structure. Two full-width buttons compete. The preview prints a parenthetical breakdown on every row.

The proposal:

1. **Reorient the screen around three steps and one action.** Keep, Merge into it, then a fixed footer with a single button whose label says exactly what will happen.
2. **Show one number per variable; hide the breakdown.** The node/style/alias split moves behind a disclosure.
3. **Adopt create-figma-plugin's UI (v4) and Figma's theme tokens.** This fixes dark mode, which is broken today, and removes about 400 lines of hand-rolled CSS.

## What I found in the current UI

These are observations from reading `src/ui.ts`, `src/ui/*.css` and `src/code.ts`. I did not run the plugin in Figma.

- **create-figma-plugin is not installed.** `package.json` has only esbuild, TypeScript and the typings. The UI is plain DOM code with hand-written CSS bundled by `build.mjs`. Adopting the library means adding dependencies and changing the build (see "Adoption plan").
- **Dark mode is broken.** `figma.showUI(__html__, { width: 320, height: 480 })` (`src/code.ts:6`) does not pass `themeColors: true`. Every `var(--figma-color-*)` falls back to its hard-coded light value, so the plugin stays white in dark Figma.
- **Three different reds mean "danger".** `#e53935` on the Merge button (`merge-form.css`), `#f24822` on the confirm dialog, and `#e53935`/`#991b1b` in error text. Success and warning use Tailwind-style hex (`#f0fdf4`, `#fffbeb`) instead of Figma tokens.
- **Dead and conflicting CSS.** `batch.css` and the tab/batch rules in `merge-form.css` style a batch mode that no longer exists (spec 020). `.success-banner`, `.empty-state`, `.warning-msg` and `.error-boundary` are each defined twice with different values. Which one wins depends on the order `readdirSync` returns files.
- **Labels are quieter than the content they label.** Section labels are 11px/600 in secondary grey. The selected variable name is 12px/500 in primary. Nothing reads as the top of the hierarchy.
- **Two equal buttons hide a sequence.** Preview and Merge sit side by side at equal width. Merge is red and filled but disabled until you preview. That is really step 1 then step 2, presented as a choice.
- **The preview tells too much.** Each row reads like `12 refs (8 nodes, 2 styles, 2 aliases)`, plus a Total row in the same format. In a 288px-wide column this wraps and becomes a block of numbers.
- **The picker is a modal inside a window of nearly the same size.** It is a 280px panel over a 320px window, with a dimmed sliver around it. That adds a layer without adding room.
- **Progress replaces the whole screen.** During scan or merge, the form disappears for a centred spinner, so you lose sight of what you're merging.
- **Errors use `alert()`.** Native browser alerts look foreign inside Figma.
- **Everything centres.** Results, errors and empty states are centre-aligned banners. Figma's own panels are left-aligned.

## Proposed layout

Window stays 320 × 480. The content scrolls and the footer is fixed.

Update 2026-11-19: the window is now 640 × 480 (`src/code.ts`, widened on 2026-11-15). The mock-ups below were drawn for 320.

### Before scanning

```
┌──────────────────────────────────────┐
│ KEEP                                 │  ← step label
│ ┌──────────────────────────────────┐ │
│ │ ■  primary                       │ │  ← swatch, leaf name
│ │    color/brand · Tokens          │ │  ← muted path · collection
│ └──────────────────────────────────┘ │
│                                      │  ← 16px between steps
│ MERGE INTO IT                        │
│  ■  blue-500           Tokens    ✕   │  ← plain rows, no chips
│  ■  accent             Legacy    ✕   │
│  + Add variables                     │
│                                      │
│                                      │
├──────────────────────────────────────┤  ← divider (sticky footer)
│ Checking references…  1,240 / 3,000  │
│ [        Merge 2 into primary      ] │  ← disabled until scan ends
└──────────────────────────────────────┘
```

### After scanning

```
│ MERGE INTO IT                        │
│  ■  blue-500           18 refs   ✕   │  ← one number per row
│  ■  accent              6 refs   ✕   │
│  + Add variables                     │
│                                      │
│  ▸ Where these are used              │  ← disclosure, closed by default
├──────────────────────────────────────┤
│ 24 references move to primary.       │  ← one-line consequence
│ blue-500 and accent are deleted.     │
│ [   Merge and delete 2 variables   ] │  ← danger, only filled button
└──────────────────────────────────────┘
```

### After merging

```
┌──────────────────────────────────────┐
│ ✓ Merged 2 variables into primary    │  ← Banner, success
│   24 references updated              │  ← muted
│                                      │
│ ⚠ 1 reference was skipped            │  ← Banner, warning (only if any)
│   Text range on "Heading" uses …     │
│                                      │
│ [        Start another merge       ] │
└──────────────────────────────────────┘
```

## Proposed changes by area

Each change lists what to reduce, group, reorder or re-emphasize, then the choices behind it.

### 1. Keep step

- **Re-emphasize:** the selected variable becomes the strongest thing on screen. Leaf name in primary text at the library's medium weight. Path and collection in muted text on a second line. A swatch for colors, or the value for numbers and strings.
- **Reduce:** remove the `×` clear button from the card. Click the card to change the selection, which already works today because the card has `cursor: pointer`. Changing "keep" clears the merge list, so a quiet tap target is better than an inviting `×`.
- **Choices:**
  - Surface: one filled card using `--figma-color-bg-secondary`, no border. It is the only filled surface in the body, which marks it as the anchor.
  - Type: split the variable path so the leaf (`primary`) reads first and the group (`color/brand/`) is muted. Long paths truncate from the group, not the leaf, with the full name in a tooltip.
  - Before selection: one `Button secondary fullWidth` labelled "Choose variable to keep". Replaces the dashed-border pseudo-button, which reads as a drop zone.

### 2. Merge step

- **Reduce:** replace the pill chips with plain list rows. Chips wrap unpredictably and can't hold a count.
- **Group:** each row is swatch, name, then trailing collection (before scanning) or ref count (after scanning), then remove. Identifying content leads and metadata trails.
- **Reorder:** "+ Add variables" sits under the list, not above it. You add to the bottom of what you already see.
- **Choices:**
  - Rows have no background or border. Hover uses `--figma-color-bg-hover`, matching Figma's layer list.
  - Ref counts use `font-variant-numeric: tabular-nums` so they line up and don't jitter while the scan runs.
  - A row whose variable has 0 references reads "unused" in muted text, which is useful information and shorter than "0 refs".

### 3. Preview: remove it as a step

Decided 2026-11-19 (Jason, decision 2): keep the explicit step and don't scan automatically. That answer covers only how the scan starts, so the first bullet and the risk below no longer apply.

- **Reduce:** remove the Preview button. Scan automatically when the merge list changes (after the picker closes or a row is removed).
- **Reduce:** drop the per-row `(8 nodes, 2 styles, 2 aliases)` breakdown and the Total row.
- **Group:** put the breakdown in a `Disclosure` titled "Where these are used", closed by default. Inside: nodes, styles and aliases as three right-aligned numbers, one line each.
- **Why:** the Reliability principle still holds, because you always see the counts before Merge is enabled. You just don't have to ask for them.
- **Risk:** on very large files an auto-scan on every change could feel slow. Mitigation: debounce, cancel in-flight scans, and show progress inline in the footer rather than taking over the screen. This needs your call (decision 2).

### 4. Footer: one action, stated as a consequence

- **Re-emphasize:** one button, full width, fixed to the bottom. Its label changes with state:
  - Nothing selected: no footer at all.
  - Keep chosen, nothing to merge: no footer.
  - Scanning: disabled, with an inline `LoadingIndicator` and "Checking references… 1,240 / 3,000" above it.
  - Ready: `Button danger` "Merge and delete 2 variables", with a one-line summary above it: "24 references move to primary. blue-500 and accent are deleted."
- **Reduce:** the confirmation dialog is only needed when the footer summary isn't enough. Keep it for the current threshold (more than 10 references or more than one variable). Shorten it to the title "Delete 2 variables?" and the one consequence sentence. Use the library's `Modal`.
- **Choices:**
  - Color: danger red appears in exactly one place, this button. Everything else is neutral, and Figma blue is reserved for selection and focus.
  - The footer is the one place a divider earns its line. It separates scrolling content from fixed chrome. Everything else groups by space.

### 5. Picker

- **Reorient:** replace the modal overlay with a full-window view. It slides in with a back arrow and search at the top, and "Add 3" in the footer for multi-select.
- **Reduce:** drop the text type badges ("Color", "Float"). The merge picker is already filtered to the keep variable's type, so the badge repeats the same word on every row. Show a small type icon only in the Keep picker, where types are mixed.
- **Group:** collection headers stay as section labels. Rows are `SelectableItem` (multi) or plain rows (single).
- **Choices:** `SearchTextbox` at the top, autofocused. The value moves to a trailing muted column instead of a second line, which halves row height and shows about twice as many variables.

### 6. Progress, errors, empty and results

- **Progress:** inline in the footer (see 4). The form stays visible and disabled. Merge progress uses the same pattern: "Updating references… 18 / 24".
- **Errors:** replace `alert()` with an inline `Banner variant="danger"` above the footer. Unexpected render errors keep a full-view fallback, but left-aligned with a single "Reload" button.
- **Empty state:** one muted line plus one sentence of help, left-aligned: "This file has no variables. Create some, then run the plugin again."
- **Results:** left-aligned `Banner`s, not centred tinted boxes. Success shows one heading line plus one muted line. Warnings each get their own warning banner, not nested inside the success box. One button: "Start another merge".

## Foundations

### Spacing and grouping

- Use the library's spacing via `Container space="medium"` (the window gutter), `Stack`/`VerticalSpace` for rhythm, and `Columns` for name/count rows. Don't write custom margins.
- Within a step: 8px. Between steps: 16px. The gap between groups is at least twice the gap within one, so steps separate by space alone, with no boxes or rules.
- One alignment edge: everything left-aligned to the container gutter. Swatches, names and the "+ Add" button all start on the same edge.

### Color and surfaces

- Turn on Figma theme colors (`themeColors: true`, which the library's `showUI` does for you) and remove every hex value. Use only Figma's semantic tokens: `--figma-color-bg`, `-bg-secondary`, `-bg-hover`, `-bg-selected`, `-text`, `-text-secondary`, `-text-danger`, `-border`, plus the library's Banner and Button variants for success, warning and danger.
- Three surfaces only: the window background, one filled card (the Keep selection), and the fixed footer (same background, separated by a divider). No shadows in the body. Modals get the library's elevation.
- Accent use: Figma blue for focus, selection and the picker's "Add" button. Red only on the destructive merge button and error banners.

### Typography

- Use the library's `Text`, `Bold` and `Muted` at Figma's 11px UI size. This goes against the general guidance not to go below 12px. I recommend it anyway because the constitution's Figma-Native principle wins: the plugin should read as part of Figma's panel, and Figma's own panels are 11px.
- Hierarchy comes from three levels, not more:
  1. Step labels: uppercase is optional. I'd use sentence-case `Bold` in primary text rather than grey semibold, so the labels lead instead of whisper.
  2. Variable names: regular primary.
  3. Paths, collections, values, counts: `Muted`.
- One heading size, used only on the results banner.
- `tabular-nums` on every count and progress number.
- Typographic characters: `…` (already mostly right), `·` as the path/collection separator, and real quotes around string values.

### Motion

- Picker view: slide in and out over 150ms with `ease-out`. Under `prefers-reduced-motion` it cross-fades instead.
- Count changes: no animation. The numbers swap in place, which tabular figures keep steady.

## Adoption plan for create-figma-plugin

Adding production dependencies and changing the build needs your approval (decision 1).

What changes:

- Add `preact`, `@create-figma-plugin/ui` and `@create-figma-plugin/utilities` as dependencies, and `@create-figma-plugin/build` as a dev dependency. All at v4.x, the current line. It uses Figma's UI3 icon set (`IconClose16`, `IconWarning16`, …).
- Replace `build.mjs` with `build-figma-plugin --typecheck --minify`. `manifest.json` is generated from a `"figma-plugin"` block in `package.json`.
- Rewrite `src/ui.ts` (335 lines) and `src/ui/picker.ts` / `confirmation-dialog.ts` as Preact components. Delete `src/ui/*.css` and `src/ui.html`.
- `src/code.ts` changes only its `showUI` call. Scan, replace and message types are untouched, so the replace engine and its tests are not at risk.

Components this would use: `Container`, `Stack`, `VerticalSpace`, `Columns`, `Text`, `Bold`, `Muted`, `Button` (primary, secondary, danger), `IconButton`, `SearchTextbox`, `SelectableItem`, `Disclosure`, `Divider`, `Banner`, `Modal`, `LoadingIndicator`.

### Suggested phases

1. **Clean-up with no new dependencies.** Turn on `themeColors`, delete the batch CSS and the duplicate rules, swap hex for Figma tokens, and replace `alert()`. Small, reversible, and fixes dark mode on its own.
2. **Library adoption.** Swap the build, port the current screens one to one onto library components, and check they behave the same.
3. **Restructure.** Add the step layout, fixed footer, auto-scan, inline progress, full-window picker and the new results view. (Decision 2, 2026-11-19: no auto-scan.)

Splitting 2 and 3 means that if something breaks, you can tell whether it was the port or the redesign.

## Decisions for you

1. Approve adding Preact and the create-figma-plugin packages, and replacing `build.mjs` with `build-figma-plugin`?
2. Auto-scan when the merge list changes, or keep an explicit "Check references" step?
   - **Answered 2026-11-19 (Jason):** keep the "Check references" button (today labelled Preview); don't count automatically.
3. Picker as a full-window view (recommended) or keep the modal overlay?
   - **Answered 2026-11-19 (Jason):** the picker becomes a full-window view.
4. Step labels in sentence-case bold (recommended) or uppercase small caps like Figma's section headers?
   - **Answered 2026-11-19 (Jason):** sentence-case bold.

Decisions recorded the same day in `product-description/bug-triage.md` also change parts of sections 4 and 6. B-03: confirm every merge that deletes a variable, so the dialog's threshold goes. B-05: the preview lists unsupported references by source variable, and Merge is disabled. B-22: a safe stop is styled apart from a failure; warnings are grouped, capped, copyable and linked to their layers; retry returns to the form with choices intact; per-source replaced counts are shown.

## Not verified

- I didn't run the plugin, so the layout observations come from the code, not from screenshots of the current UI.
- I didn't check how long a scan takes on a large real file, which decision 2 depends on.
- create-figma-plugin's exact spacing values and its UI3 match are taken from its component exports and docs, not from a test build.
- Contrast of the proposed token pairs was not measured. They are Figma's own tokens, so they should match Figma's panels.

## Phase 3 as built (2026-11-20)

Built as proposed, with the 2026-11-19 decisions and the #137 calls where they differ:

- **Steps.** "Keep this variable" and "Merge these into it" as sentence-case bold labels in primary text; 16px between steps, 8px within. The keep card is the one filled surface, leaf name first, group and collection muted, value trailing for non-colors; clicking it opens the picker, and a muted "Change" shows on hover. Sources are plain rows with the group muted before the leaf, the collection trailing before a check and one number after it ("21 references", "unused", or "8 can’t be merged" in red), and a remove button.
- **Check references stays a button** (decision 2), labelled "Check references" instead of "Preview". The breakdown sits in a closed "Where these are used" disclosure, with a note that inherited bindings aren't counted again.
- **Footer.** One action: "Check references" before a check, "Check again" when the counts are out of date (B-06) or something stops the merge (B-05), otherwise "Merge and delete N variables" in danger red under a one-line consequence. Check and merge progress show in the footer with the form disabled above it. Result screens put their actions there too.
- **Confirmation.** Every merge is confirmed (B-03), so the proposal's threshold doesn't apply. The dialog stays the plain-DOM one restyled in phase 2, not the library `Modal`, because its focus-safety tests (B-01: Cancel focused, Enter not intercepted) run against it; moving it needs a DOM test setup first.
- **Picker.** A full-window view (decision 3) that slides in over 150ms (a fade with reduced motion), with back and a title, search focused on open, and "Add N" (off with nothing ticked) for several. Type icons show only in the keep picker. Escape goes back, the arrow keys move between rows, and focus returns to the opener.
- **Results.** Follow B-22 rather than section 6: a success banner with per-source counts, a warning banner for a safe stop, a danger box for an incomplete merge, grouped and linked problems with Copy all, and "Back to merge" alongside "Start over".
- **Errors** sit at the foot of the form, by the footer. The empty state is left-aligned and says new variables appear when you come back to the window.

Not verified in Figma: the browser screenshots used approximate Figma theme tokens, so contrast, spacing against Figma's own panels, and the picker animation still need a look in the real plugin window.
