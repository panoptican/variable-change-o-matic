# 008: Error Handling & Completion Feedback

## Status: COMPLETE

## Description

Comprehensive error handling, validation, and user feedback across all plugin workflows. This covers type mismatch prevention, edge case handling (variables used by styles, empty files), error messaging, and polished completion feedback for both single merge and batch mode.

## Goals/Objectives

- Prevent users from executing invalid operations with clear, pre-execution validation
- Handle edge cases gracefully without crashing the plugin
- Provide clear, actionable error messages that tell users what went wrong and what to do
- Ensure completion feedback is informative and builds user confidence

## User Interface

- **Inline validation:** Type mismatch and conflict errors appear as inline messages near the relevant picker or table row (red text or banner).
- **Pre-execution validation summary:** Before executing (single or batch), a validation pass runs and surfaces any issues. Execution is blocked until resolved.
- **Execution errors:** If a variable can't be deleted (e.g., referenced by a style), the results summary shows a warning per variable with a reason.
- **Empty states:** If the file has no variables, the plugin shows a friendly message instead of empty pickers: "No variables found in this file."
- **Completion toast/banner:** After a successful merge, a green success banner summarizes results.

## Acceptance Criteria

- [ ] Selecting a keep variable of type COLOR prevents selecting merge variables of type FLOAT/STRING/BOOLEAN (and vice versa)
- [ ] Attempting to merge with no merge variables selected shows a validation error
- [ ] Batch conflict detection (keep in one group = merge in another) shows a specific error naming the conflicting variable
- [ ] If a merged variable can't be deleted (style reference), the result reports it as a warning — not a failure — and the replacement still succeeds
- [ ] A file with 0 variables shows an empty state message
- [ ] A file with 0 references to a merge variable shows "0 references" in preview (not an error)
- [ ] Network/API errors from the Figma Plugin API are caught and shown as user-friendly messages
- [ ] No unhandled exceptions crash the plugin UI

## Testing Approach

- Manual: Select a COLOR keep variable, attempt to add a FLOAT merge variable, verify it's blocked
- Manual: Click "Merge" without selecting merge variables, verify validation error
- Manual: In batch mode, create a conflict (same variable as keep and merge), verify error message names the variable
- Manual: Create a paint style that references a variable, merge that variable, verify the replacement works but deletion shows a warning
- Manual: Open the plugin on an empty file, verify the empty state
- Manual: Trigger an unexpected scenario (e.g., delete a variable externally while plugin is open), verify graceful handling

## Dependencies

- 003: Variable Picker UI (inline validation display)
- 004: Scan & Preview Engine (scan errors)
- 005: Bulk Replace & Auto-Delete Engine (execution errors, deletion failures)
- 006: Single Merge Workflow (validation integration)
- 007: Batch Mode (conflict validation integration)

## Technical Considerations

- Wrap all Plugin API calls in try/catch to prevent unhandled crashes
- Variable deletion can fail if the variable is bound to a style — `variable.remove()` may throw. Catch and report.
- Variables may be deleted or renamed externally while the plugin is open — handle stale references gracefully (re-scan if needed)
- Consider a global error boundary in the UI that catches rendering errors and shows a recovery message

## Subtasks

- [ ] Implement type-compatibility gate on the merge picker (filter by keep variable's `resolvedType`)
- [ ] Add form-level validation: require at least one merge variable before enabling preview/execute
- [ ] Implement batch conflict detection algorithm and error message generation
- [ ] Add try/catch around variable deletion with per-variable warning reporting
- [ ] Build empty state component for files with no variables
- [ ] Build inline error/warning message components (red for errors, yellow for warnings)
- [ ] Build success banner component for completion feedback
- [ ] Add global error boundary to catch and display unexpected UI errors
- [ ] Handle stale variable references (re-validate before execution if data is old)
