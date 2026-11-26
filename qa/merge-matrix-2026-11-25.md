# Merge matrix, replacement coverage and 10k timing — hand test, 2026-11-25

Built by an agent through Figma Console MCP in a new blank file, which is still named "Untitled": https://www.figma.com/design/c5O3ricsQfgtpkHiJEdcng. Rename it, e.g. "Disposable - Merge matrix QA - 2026-11-25". It is disposable: nothing else uses it.

Every case has its own variable pair in the collection **QA merge pairs** (one mode, "Default"). Merge `…/source` into `…/keep`. Pairs don't overlap, so the cases can run in any order. Each case frame on the canvas repeats its expected result. Sources are red (`#E5484D`) and keeps are green (`#30A46C`).

How to run one case: choose the keep variable, add the source under "Merge these into it", then click **Preview**. Merge stays disabled until a preview has run; it also stays disabled when the preview lists layers it couldn't read. Changing the selection clears the preview, so preview again after any change. With more than 10 references, Merge asks you to confirm first.

## Page 1 · Variant + nested matrix (specs 005, 016)

Merge `matrix/color-source` → `matrix/color-keep`, then `matrix/space-source` (8) → `matrix/space-keep` (16).

Expected for both: the merge completes, the source is deleted, there are no warnings, and nothing red is left on the page.

Components: `QA Icon` (fill bound); `QA Button` set, State Default/Hover/Disabled × Size Small/Large (fill, Hover stroke, Disabled label fill, Large side padding bound); `QA Card` (stroke and gap bound; contains a Button instance and a hidden Icon instance); paint style `QA/Matrix fill` bound to the source; `matrix/color-alias` → source.

- M1: all six variants, inherited.
- M2: top-level instance fill override bound to source.
- M3: instance override to a raw blue fill. Must stay blue.
- M4: variant swapped after placing (Default/Small → Hover/Large).
- M5: nested Card → Button → Icon, inherited.
- M6: nested Button fill override bound to source, with its Icon overridden to `matrix/color-keep`.
- M7: hidden nested children. Unhide them afterwards and check they are green.
- M8: nested instance swapped to Disabled/Large.
- M9: detached Card (a frame holding a Button instance).
- M10: Frame → Group → Frame → Card instance.
- M11: paint style used by a rectangle and as a Button instance fill. Both must stay attached.
- M12: alias. The variable now points to keep; the rectangle stays bound to the alias.

Not buildable: binding a variant property to a variable (spec 016 asks this). Figma does not allow it.

Observation at build time: the M6 nested Button renders grey (the paint's raw fallback) even though the API reports it bound to `matrix/color-source`. M2's top-level override renders red. Check how it looks on the canvas before merging, so a grey result afterwards isn't read as a failure.

## Page 2 · Replacement safe stops (1.0 behavior per the 2026-11-19 ship call)

Every case pairs a subject Figma can't safely rewrite with a control, which is an ordinary supported binding to the same source. Expected for each case: the merge stops before rewriting anything. The control still uses the source, the source is not deleted, and the warning names the subject.

- S1, range typography: the first two words have fontSize bound to `range-type/source` (28). Control: rectangle width bound to the same variable.
- S2, range fills: "Red words" have a range fill bound to `range-fill/source`. Control: rectangle fill.
- S3, component properties: a `QA Tag` instance binds Label (text) to `prop-text/source` and Show dot (boolean) to `prop-bool/source`. Controls: a text layer's content and a rectangle's visibility. Merge each pair separately.
- S4, composed colors: `composed/semantic` = `composed/source` at opacity 60, used by the first rectangle. Control: second rectangle bound to the source directly.
- S5, extension overrides: **not built**. Figma refused: "Cannot create extended collections outside of enterprise plan." Covered only by the automated test.
- S6, prototype: "Toggle" sets `proto/source` on click; "Branch" has a conditional that reads `proto/source`. Control: a rectangle whose visibility is bound to it.

Later, when replacement support lands, the same file becomes the test for it: each subject should then move to its keep.

## Page 3 · Perf 10k (spec 015)

The page has 100 frames × 99 rectangles plus the section (10,001 layers); the whole file has 10,203. Every rectangle's fill (9,900) is bound to `perf/source`.

Time the scan and the merge separately with a stopwatch:

1. Scan: start when you click Preview, stop when the counts appear.
2. Merge: click Merge, start when you click Merge in the confirmation dialog, stop at the result screen.

- Spec target: scan plus merge under 5 s together.
- Figma stays responsive: try panning during the scan.
- Progress shows during the scan.
- B-04: replacement has no pause or progress, so watch for a freeze at 100%.

The plugin has no timer of its own.

For reference, a plain `findAll` over all three pages took 34 ms at build time. That is not plugin timing.

## Results

Hand pass by Jason, reported 2026-11-25. Results are as he reported them; the agent did not watch the runs.

- Matrix color and space, and S1, S2, S3, S4, S6: "everything seems to work as expected." No case was called out as failing.
- Perf (stopwatch): Preview 1.6 s, Merge 4.1 s, 5.7 s together. Each step is under 5 s, but the total misses spec 015's combined target of under 5 s. Jason accepted 5.7 s as meeting spec 015 for 1.0 on 2026-11-25. Responsiveness wasn't reported separately.
- Observed: every Preview and Merge covers the whole file, whatever is selected. Jason decided on 2026-11-25 to keep the whole-file merge: a source can only be deleted after a whole-file audit.
