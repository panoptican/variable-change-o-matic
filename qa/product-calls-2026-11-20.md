# Product calls and Phase 3: Figma hand checks (2026-11-20)

What to check by hand in Figma for the #137 product calls (B-02, B-03, B-05 to B-09, B-17, B-21, B-22) and the #308 Phase 3 layout. Automated tests use a fake Figma API, and screenshots came from a browser harness with approximate theme tokens, so none of this has run in Figma yet.

## Setup

1. Check out `308/phase-3` (the top of the stack; it holds every unit) and run `npm run build`.
2. In Figma desktop: Plugins → Development → Import plugin from manifest, pick `manifest.json`.
3. Use a disposable file. The merge writes and deletes variables, saves a version, and writes plugin data to the file.

For B-02 there is also a native check in the QA harness: `node scripts/build-qa.mjs`, then run it in a new empty file named exactly `Disposable - Variable Merge QA - 2026-10-16` (see `specs/merge-safety-verification.md`). The new check is "Whole-layer text font size is rewritten (B-02)".

## #137 product calls

1. **B-02, whole-layer typography.** Bind a number variable to a text layer's font size across all its text; merge it into another number variable scoped for font size. Expect "Merged", the layer now bound to the keep variable, and no layout jump. Repeat for line height, letter spacing, font weight, and a string variable on font family. Then bind only the first word: the check lists it under its source ("Only part of the text uses this variable…") and Merge is off. A layer whose font is missing on this computer is listed as a font problem. Also: a weight binding that changes weight (a 400 source into a 700 keep) on Inter Regular text completes and the text turns bold; a text style with a bound font size merges and its layers follow it; text partly on a text style is listed as a problem at the check.
2. **B-03, always confirm.** One source with 0 to 3 references: the dialog appears. Cancel has focus; Enter cancels.
3. **B-05, blockers in the check.** Bind a source to a component property and to some fills. The check lists the property under that source, the row says "1 can’t be merged", and the footer offers only "Check again".
4. **B-06, live refresh.** With the plugin open, rename a chosen variable in the Variables panel and move the pointer back: the new name shows. Delete a chosen source: it leaves the list with a note. After a check, change a bound fill: "The file changed after the last check." Move a layer instead: the counts stay current. Merge, press Cmd+Z on the canvas, move back to the window: the result says the sources are back.
5. **B-07, scopes.** Scope the keep variable to Stroke only; use the source as a frame fill. The check lists "Frame fill isn’t one of …’s scopes" and Merge is off. A keep variable in another collection whose scopes cover the uses merges normally.
6. **B-08, published sources.** In a library file, check a published source: a warning in the check and in the dialog. In a file that publishes nothing: no warning.
7. **B-09, checkpoint and last result.** After a merge, version history has "Before merging into <keep>" saved just before it, and restoring it brings the sources back. Close the plugin during a long merge, reopen: "From the last merge in this file…" shows once, and not on the next open. Undo a merge, then reopen: nothing is shown. Decide whether collaborators should also see the last result once (they do now).
8. **B-17, counts match.** In a file with a paint style on layers and a component with instances, the check's total equals "N references now use it" after the merge. Include a Button component holding an Icon instance whose fill override uses the source, with a Button instance on an earlier page: after the merge the instance has no new override, and the counts still match.
9. **B-21, one place per failure.** Delete a chosen variable between the check and the merge: "Couldn’t merge" shows at the foot of the form with your choices (less the deleted one). A failed check shows in the same place.
10. **B-22, result screen.** A safe stop with many problems: groups, five per group, "Show more", Copy all pastes the full list, and clicking a layer name selects and zooms to it (also on another page, and a hidden layer inside an instance). Back to merge keeps your choices; per-source counts show on success.

## #308 Phase 3

11. Light and dark in real Figma: muted text contrast, the keep card, the warning and danger boxes, the footer divider.
12. Picker: fills the window and slides in; search has focus; Escape and Back return; up and down move between rows; "Add N" is off with nothing ticked; type icons show only when choosing the keep variable; focus returns to the opener.
13. Footer: on a large file (10,000 layers), check and merge progress show in the footer with the form dimmed above; Cancel stops a check.
14. Clicking the keep card changes it and clears the sources.
15. Long names truncate the group before the leaf; nothing overflows at 640 × 480.

## Still open from earlier

From `qa/safety-fixes-2026-11-06.md` and Spindle #311, still unchecked in Figma:

- B-01: Cancel focused on open; Enter on Cancel cancels; Enter on an explicitly focused Merge merges; Escape cancels.
- B-25: merge a into k, then b into k; one Undo restores only b, a second restores a; Redo works; edits from another plugin in between survive; a partial merge undoes alone. With B-09, also confirm that the result record (written inside the merge's undo step) doesn't add an Undo step of its own.
- #311: light and dark both look right; merge and the dialog work.
