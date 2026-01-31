# 006: Single Merge Workflow

## Status: COMPLETE

## Description

The end-to-end UI flow for performing a single merge operation: pick a keep variable, pick one or more merge variables, preview reference counts, confirm, execute, and see results. This is the primary and simplest workflow in the plugin.

## Goals/Objectives

- Provide a fast, focused workflow for the most common use case: merging a few variables into one
- Make the operation feel safe by showing a preview before execution
- Deliver clear results so the user knows exactly what changed

## User Interface

- **Step 1 — Select keep variable:** A variable picker (single-select) labeled "Keep this variable". Selecting populates the field with the variable name and collection.
- **Step 2 — Select merge variables:** A variable picker (multi-select) labeled "Merge these into it", filtered to the same type as the keep variable. Shows selected variables as removable chips/tags.
- **Step 3 — Preview:** A "Preview" button triggers a scan. Below the pickers, a summary shows each merge variable with its reference count (e.g., "gray/100 — 12 references", "gray/300 — 8 references"). Total references shown at the bottom.
- **Step 4 — Execute:** A primary "Merge" button (disabled until preview is complete). Clicking it executes the replacement.
- **Step 5 — Results:** After execution, the UI shows a results summary replacing the preview area: "Replaced 20 references. Deleted 2 variables." with a "Done" or "Start new merge" button to reset.

## Acceptance Criteria

- [ ] User can select a keep variable via the picker
- [ ] User can select one or more merge variables, filtered by the keep variable's type
- [ ] Preview displays accurate reference counts per merge variable
- [ ] Merge button is disabled until preview is complete
- [ ] Execution replaces all references and deletes merged variables
- [ ] Results summary shows replacement and deletion counts
- [ ] User can reset the form to start a new merge
- [ ] Form resets cleanly (no stale state from previous merge)

## Testing Approach

- Manual: Complete the full single merge flow end-to-end — pick keep, pick merges, preview, execute, verify results
- Manual: Verify the merge button is disabled before preview
- Manual: After merge, open Figma's variables panel and confirm merged variables are gone
- Manual: After merge, inspect layers that previously used merged variables and confirm they now reference the keep variable
- Manual: Reset and perform a second merge to verify clean state

## Dependencies

- 003: Variable Picker UI (picker component)
- 004: Scan & Preview Engine (reference counting)
- 005: Bulk Replace & Auto-Delete Engine (execution)

## Technical Considerations

- The UI should disable interaction during scan and execution to prevent double-submits
- Consider a loading/spinner state during scan and execution
- The "Merge" button should use a destructive/warning style since the operation deletes variables

## Subtasks

- [ ] Build the single merge form layout (keep picker, merge picker, preview area, action buttons)
- [ ] Wire keep variable picker to set keep selection and trigger type filter on merge picker
- [ ] Wire merge variable picker to allow multi-select and display selected as chips
- [ ] Implement "Preview" button that triggers scan and displays reference counts
- [ ] Implement "Merge" button that triggers execution and disables UI during processing
- [ ] Build results summary view (replacement count, deletion count, reset button)
- [ ] Add loading states for scan and execution phases
- [ ] Implement form reset for "Start new merge" flow
