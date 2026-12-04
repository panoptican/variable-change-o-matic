# Merge safety reconciliation — 2026-10-16

## Contract

Specs 009–013 require safe replacement before source deletion. The previous implementation had warning reporting and pre-execution UI validation, but deleted source variables after failed replacements, relied on paint-summary array positions, and used an undocumented gradient setter. This file is the living implementation and verification record; old pseudocode and unchecked scaffold tasks are not evidence of current behavior.

A merge validates its whole input before changing anything: sources must exist, be local, share the keep type, exclude the keep variable, and not be dependencies of the keep variable. Duplicate IDs are normalized. Empty selections fail. A known unsupported source binding prevents mutation. After supported replacements, every retained binding must be re-read and verified; any write/inspection/staleness failure retains all sources. A final full synchronous reference audit immediately precedes deletion, including source-to-source aliases. Partial replacement is reported honestly, with no automatic rollback or deletion on uncertainty.

## Failure cases written before implementation

- API rejects a paint change, rejects array assignment, or silently ignores a write.
- Compact paint summary arrays do not line up with paint positions.
- Gradient stop aliases live on `ColorStop.boundVariables.color`, including repeated and keep-variable stops.
- Effects, grids, and paint/effect/grid/text styles contain nested references.
- Text ranges, component properties, and prototype actions contain references that cannot be safely updated by whole-node setters.
- Keep is also a source; missing/remote/type-mismatched inputs; empty/duplicate IDs.
- Keep depends directly or transitively on a source, creating a cycle after remapping.
- Keep/source/node disappears during traversal; reading or writing a property throws.
- One successful replacement followed by failure must report the successful part and retain all source variables.
- Internal aliases between sources need different treatment from aliases in surviving variables.

The initial 19-test suite was run against the unchanged engine; its output is retained in `qa/runs/2026-10-16/variable-merge-red-tests.txt`. Eighteen tests failed on the original engine; one existing alias-mode case passed. Test doubles are used to inject failures and races that are not reliably reproducible in a live Figma document. Native disposable-file QA remains necessary to validate Figma serialization and rendering.

## API evidence

Checked official docs on 2026-10-16 and the existing locked `@figma/plugin-typings` 1.123.0:

- [Paint and ColorStop](https://developers.figma.com/docs/plugins/api/Paint/): gradient stop bindings are on the stop; bindable field is color. Position bindings in spec 009 are not in the public contract.
- [Variables API](https://developers.figma.com/docs/plugins/api/figma-variables/): `setBoundVariableForPaint` takes a SolidPaint, a field, and a variable. There is no documented fourth gradient/index argument.
- [Node boundVariables](https://developers.figma.com/docs/plugins/api/properties/nodes-boundvariables/): array values summarize bindings, including text ranges and component properties.
- [Working with variables](https://developers.figma.com/docs/plugins/working-with-variables/): range-specific text setters are distinct from whole-node setters.
- [Component properties](https://developers.figma.com/docs/plugins/working-with-component-properties/): definition and instance values can carry their own variable aliases.

## Verification

Baseline: existing branch `implement-remaining-specs`, clean working tree. `npm ci --ignore-scripts`, build, and TypeScript check passed. No production dependencies added. No network auto-update, commit, push, or publication is part of this run.

Implemented shared reference enumeration, input/dependency validation, read-back verification, safe source deletion order, and a final synchronous audit. Styles and main components are updated before consumers to preserve inherited bindings. Unsupported text-range, component-property, prototype, and unexplained summary references stop before mutation. These are safe stops, not implemented replacement support.

Automated verification currently passes 37 tests with Node's built-in test runner and the existing esbuild. The synthetic 10,000-node merge plus final scan ran in roughly 30 ms in the local test doubles; this is not a Figma performance claim. Build and TypeScript checks pass. Native fixture harness also type-checks against the locked Figma typings with the project's skipLibCheck setting. The final production build and `git diff --check` passed. An optional `--noUnusedLocals` probe flags the pre-existing, unchanged `rgbaToCSS` helper in `src/ui/picker.ts`; that flag is not a configured project check and is not treated as a merge-safety blocker.

Commands:

```sh
npm test
npm run typecheck
npm run build
node scripts/build-qa.mjs
```

The native harness is `tests/figma-qa.ts`; it imports the production scan/merge modules, builds to `/private/tmp/variable-merge-native-qa/manifest.json`, and refuses to run unless the document is empty and named exactly `Disposable - Variable Merge QA - 2026-10-16`. It covers sparse fills, multiple strokes, four gradient types, paint/effect/grid styles, scalar/grid bindings, aliases, style attachment, components/instances, and text-range safe stop. No original user document is opened or modified by the harness. Native execution passed the ten checks listed below. The harness can reopen its saved report without rerunning merges. Its original saved report retains the unbound-paint assertion mismatch; the viewer rechecks the actual paint read-only and explains Figma's normalization.

### Independent safety review

A separate read-only reviewer found two deletion gaps beyond the locked typings: nested aliases in `VariableComposedColor` and `ExtendedVariableCollection.variableOverrides`. Both were reproduced red-first and are now conservative safe stops; nested dependencies also participate in keep-cycle validation and source deletion ordering. The reviewer rechecked eight in-memory cases, including references introduced during replacement, and closed both findings with no new deletion gap in that bounded review. Stable rechecked source hash prefixes: replace `1cd6a4ce`, references `aa94c7b5` (before final whitespace/documentation-only edits).

### Native Figma evidence

Passing disposable fixture: [Disposable - Variable Merge QA - 2026-10-16](https://www.figma.com/design/D8yVCFd4txEoDd8uvZkYWB).

- Color merge: 15 verified replacements, 1 deleted source, no warnings. Preview inventory was 13 node references, 2 style references, and 1 alias; a style-consumer reference updated through its owner and was not counted as an additional write.
- Final scan: no deleted source IDs remained in node, style, or variable aliases.
- Four gradient types: all three stop bindings point to the keep variable; canvas renders the keep green with preserved 0.8 paint opacity.
- Sparse fill: unbound first fill stayed RGB approximately `(0.8, 0.8, 0.8)` with `boundVariables: {}`. Initial assertion incorrectly expected the binding property to be absent. A read-only recheck corrected the assertion; it did not re-execute a merge.
- Both strokes use the keep variable; semantic alias also points to keep.
- The paint-style consumer remains attached to its style.
- Scalar width, grid payload, and grid style: 3 replacements, 1 deletion, no warnings.
- Main component and instances: 2 actual writes, 1 deletion, no warnings; all instance references resolve to keep.
- Unsupported mixed text range: 0 writes, 0 deletions, explicit unsupported-reference warning; the source variable remains.

Small color fixture timing was 30 ms for merge plus the subsequent scan/checks. This is not the 10,000-layer performance acceptance test.

Generated evidence is retained locally under `qa/runs/2026-10-16/` (ignored by Git): native report AX text, report screenshot, canvas screenshot, setup-attempt screenshot, original red tests, composed-value red tests, final green tests, and the exact native plugin bundle/manifest under `native-plugin/`. Full path: `/Users/jason/Projects/figma-plugins/variable-change-o-matic/qa/runs/2026-10-16/`.

The first disposable file [setup attempt 1](https://www.figma.com/design/f2Jq48aUeLU4gWPg8UuXRK) is retained with that suffix. Figma rejected the prototype reaction fixture before report generation; no earlier assertions from that attempt are claimed as passed. The one fresh retry used a valid text-range fixture. No existing user document was selected for writes; all mutation occurred in newly created empty, exact-name guarded drafts. Existing user tabs were left intact and Figma returned to its original Home tab. This establishes the scoped operation boundary, not a content-hash audit of unrelated files.

Remaining acceptance gaps: range-specific typography/fills, component-property, composed-color and extension-override replacement; prototype updates; full instance/variant/nested matrix; real Figma 10,000-layer timing and responsiveness; alias-name tooltips. Published-library references in other files cannot be enumerated by this local-file plugin. Source deletion is restricted to local variables; this run does not claim cross-file library safety. The replacement items in this list moved past 1.0 on 2026-11-19; see [the ship call](#ship-call-2026-11-19).

## Binding summary as a read filter (2026-11-15)

The scan skips reading a layer's fills, strokes, effects and layout grids when `node.boundVariables` lists nothing for that field. That is safe only if the summary lists every binding inside those arrays, including gradient-stop colors.

- Blank file, created then removed: linear, radial, angular and diamond gradients on both fills and strokes, two bound stops each. All 8 summaries listed both stop variables. An unbound gradient left the summary empty. Nothing was left in the file.
- Real file, read only (no writes): 153,747 visible layers; 50 bound gradients and 65,199 bound solid paints, all listed in their summaries.
- Timing in the same real file, read only: on 60,000 of its 184,490 layers (hidden instance children included), the per-layer reads fell from 7.9 s to 3.6 s. Gathering all layers with `findAll` took 1.9 s.

## Ship call (2026-11-19)

Jason decided to ship with the current safe stops as the 1.0 behavior. The remaining replacement coverage moves to later: range-specific typography and fills beyond the whole-layer case, component properties, composed colors, extension overrides, and prototype updates. Until that work lands, each of these stays a safe stop: the merge stops before rewriting and keeps every source variable. The whole-layer typography case is decided separately, as B-02 in `product-description/bug-triage.md`.

## Hand-test fixture (2026-11-25)

A disposable file now holds the variant and nested-instance matrix, one safe-stop case for each deferred replacement item, and a 10,000-layer timing page. Extension overrides could not be built: that needs an Enterprise plan. Cases, expected results and a results section are in `qa/merge-matrix-2026-11-25.md`. Jason's hand pass the same day: every matrix and safe-stop case behaved as expected. On the 10k page, stopwatch times were Preview 1.6 s and Merge 4.1 s, 5.7 s together: each step is under 5 s, but the total misses spec 015's combined target. Jason accepted that as meeting spec 015 for 1.0. Preview and Merge always cover the whole file, whatever is selected. Jason decided to keep that, because a source is deleted only after a whole-file audit finds no remaining reference.

## Outcomes and failure surfaces (2026-11-20, B-21 and B-22)

Each kind of ending has one place in the window, decided by what happened to the file, not by where the code noticed it.

- **Refused** (`MergeRefusedError`): nothing was checked for blockers or changed. A chosen variable is missing, local/type/cycle validation fails, or the file couldn't be inspected. This holds whether validation fails before inspection or after it. Shown on the form, with the user's choices kept. A failed preview uses the same surface.
- **Stopped** (`outcome: 'stopped'`): the merge found something it can't do safely and wrote nothing. Shown on the result screen in the warning style.
- **Incomplete** (`outcome: 'incomplete'`): at least one write was attempted, then something failed; every source not yet deleted is kept. Shown on the result screen in the danger style, with Undo advice. An exception that escapes the merge is shown the same way, with unknown counts.
- **Complete**: every reference moved and every source was deleted.

Warnings are structured `Issue`s (kind, location, detail, layer ID, source ID). The result screen groups them by kind, shows five per group with "Show more" up to 100, copies all of them as text, and selects a warning's layer in Figma when clicked. A failed rewrite is no longer reported a second time by the final audit. "Back to merge" returns to the form with the same choices, dropping any variable that has gone. Per-source replaced counts and deleted/kept status are shown.

## Preview counts and blockers (2026-11-20, B-17 and B-05)

Preview now runs the merge's own reference enumeration (`previewMerge` in `src/preview.ts`) and counts only what the merge will write:

- A layer field attached to a style (`fillStyleId`, `strokeStyleId`, `effectStyleId`, `gridStyleId`, `textStyleId` set to a style) is counted once, through the style.
- An instance binding that equals its owner's binding at the same field moves with the owner and is not counted. The merge now rewrites instance layers shallowest first (fewest ID segments), so an owner inside a component is always rewritten before the instances that inherit from it, even when they come earlier in the file; before, walk order could reach the instance first and create an override. The owner is the instance's main component, or, for an instance sublayer, the component layer its ID names (`I<instance>;<layer>`, one more segment per nesting level). An override bound to the source is still counted. These marks only affect counts; the merge still re-reads and verifies every reference.
- Aliases held by other sources in the same merge are deleted, not rewritten, and are not counted.

References the merge can't rewrite safely are listed under their source variable with a link to each layer, together with unreadable layers, and Merge stays off while any are present. Known gap: an instance override that happens to equal its main component's binding counts as inherited, so the count can be one low; nothing is skipped by the merge because of it.

## Scopes and published sources (2026-11-20, B-07 and B-08)

- **B-07, refused by scope.** Each reference carries the variable scope its use falls under (`scope` on `VariableReference`): fills by layer kind (Text, Frame for frames/components/instances/sections, Shape otherwise), Stroke, Effects (color or number), the scalar layer fields (width/height, gap, corner radius, stroke width, opacity, text content) and the text fields. A source use the keep variable isn't scoped for (`ALL_SCOPES`, the exact scope, or `ALL_FILLS` for any fill) is a blocker in the preview and a safe stop in the merge. Uses Figma doesn't scope are not checked: variable aliases, paint and grid styles, layout grids and `visible`. The keep variable may be in another collection. The native QA harness's color variables now use `ALL_FILLS` instead of `SHAPE_FILL`, since its component fixture binds a frame fill.
- **B-08, published sources.** Preview reads each source's `getPublishStatusAsync()`; `CURRENT` or `CHANGED` counts as published. The preview and the confirmation say so; it is a warning, not a stop. If Figma can't give the status, the preview says it couldn't check.

## Whole-layer text typography (2026-11-20, B-02)

Figma reports a text layer's typography fields (font family, style, weight, size, line height, letter spacing, paragraph spacing and indent) as a list of the variables bound across its ranges. When the list has one variable and `getRangeBoundVariable(0, length, field)` returns that same variable, the whole text uses it: the merge rewrites it with `setRangeBoundVariable` over the full length and verifies it with the same getter. Before the merge's undo step it loads every font the rewrite will use: the layer's own fonts and, when a family, style or weight binding changes value, the font it switches to (for weight, whose style name can't be predicted, every installed style of the layer's families). Text-style typography bindings and text-content bindings load their fonts the same way. A font that won't load stops the merge with nothing written. Everything else stays a safe stop with a reason: several variables across the text, a partly bound range, text partly on a text style, empty text, a missing font, or ranges that can't be read. The native QA harness has a new whole-layer font-size check; it has not been run in Figma yet.

## Confirmation, checkpoint and last result (2026-11-20, B-03 and B-09)

- **B-03.** Every merge is confirmed; the old threshold (more than 10 references or more than one source) is gone. The dialog says how many references move, which variables are deleted, that a version is saved first, and which sources are published.
- **B-09, checkpoint.** `executeMerge` takes hooks. `beforeWrite` runs after every check (validation, blockers, scopes, fonts) and before the undo step and first write; the plugin uses it to call `figma.saveVersionHistoryAsync("Before merging into <keep>", …)`. If the version can't be saved, the merge is refused with nothing changed. Safe stops save no version. The choices are validated again after it, since saving yields to Figma.
- **B-09, last result.** `onFinished` runs synchronously inside the merge's undo step once the outcome is known; the plugin writes the result (first 100 issues plus the total) to the document root's plugin data under `lastMerge`. Undoing the merge takes the record back with it. The window marks a result seen (in `figma.clientStorage`, per person and computer) when it shows it; on open, an unseen record is shown as "From the last merge in this file …". A collaborator who hasn't seen it will see it once too. Merges that stop without writing aren't recorded, including a stop found after the undo step began (a binding that changed while fonts loaded or the version saved), so the file and the previous record are left as they were.
## Live refresh (2026-11-20, B-06)

The plugin listens for `documentchange` and `stylechange`. When a change could alter references (a create or delete, a style edit, or a change to a fill, stroke, effect, grid, size, spacing, radius, stroke width, opacity, text, typography, style ID, component property or reaction), it waits for changes to settle (400 ms, at most one update every 1.5 s, never mid-operation), then tells the window the counts may be out of date and sends a fresh variable list. Moving, renaming and locking layers send nothing, so dragging layers around doesn't make the plugin re-read every variable. Figma sends no event for variable edits, so the window also asks for a fresh list when the pointer comes back to it or it gains focus, at most every 1.5 s.

The form renames chosen variables from each fresh list and drops any that are gone, with a note. Out-of-date counts get a note and turn Merge off until references are checked again; the merge never relied on them. An open picker reads the live list. On the result screen, a deleted source that reappears (as after Undo) is called out, since the result no longer matches the file.
