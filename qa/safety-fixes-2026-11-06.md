# B-01 / B-25 safety fixes — 2026-11-06 (America/Chicago)

Scope: only the two confirmed high-severity defects from the sibling product-description `bug-triage.md` (CONF-05 / UNDO-03). The ten product-policy calls remain undecided; no confirmation threshold, supported-reference coverage, stale-state policy, or publication behavior changed.

## Changes

- Confirmation no longer intercepts Enter globally: native button activation controls the outcome. Destructive confirmations initially focus Cancel; non-destructive confirmations retain their existing focus. Escape still cancels.
- `executeMerge` calls `figma.commitUndo()` immediately before the synchronous mutation phase, and in `finally` after it. This isolates prior writes and finalizes successful, partially successful, and exceptional runs. Read-only validation failures and unsupported-reference safe stops do not start a merge undo step. The final audit and deletion remain uninterrupted.

## Automated evidence

- Added DOM-contract tests (not a browser): initial Cancel focus, explicit Cancel focus + Enter not intercepted, explicit Merge focus + Enter not intercepted, Escape/listener cleanup, unchanged non-destructive focus.
- Added mock Figma boundary snapshots for two consecutive merges with earlier/intervening plugin edits, partial replacement, unexpected exception after writing, and read-only safe stops.
- Before the fixes: 40 passing / 5 failing tests (the extra explicit-Cancel regression was added with the fix).
- After the fixes: `npm test` — 46 passing / 0 failing, including the pre-existing 10,000-node synthetic test; `npm run typecheck`, `npm run build`, and `git diff --check` pass.
- `dist/code.js` and `dist/ui.html` rebuilt locally; generated dist is ignored by git.
- API reference: https://developers.figma.com/docs/plugins/api/properties/figma-commitundo/

## Still requires an isolated, disposable Figma file

No real design files were opened or modified. Automated snapshots verify boundary placement, not Figma's actual history stack, and DOM-contract tests do not synthesize browser-native keyboard activation.

1. Open a destructive confirmation: Cancel should have focus. Enter should cancel without replacement/deletion. Reopen, explicitly focus Merge, and Enter should merge. Escape should cancel from either button.
2. Merge a into k, then b into k. One canvas Undo should restore only b and its bindings; a must remain merged. A second Undo should restore a. Verify Redo too.
3. Repeat with disposable writes from another plugin before/between merges: Undo of the last merge must retain those earlier/intervening changes.
4. Exercise a partially successful merge and Undo: only that run's successful writes should revert.

Do not interpret this implementation as fixing B-06 (the UI does not refresh on Undo), deleted-before-merge variables, or the other product-call/backlog items. No repository/remote was created, no push or publish performed.
