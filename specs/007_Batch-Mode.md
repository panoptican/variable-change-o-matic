# 007: Batch Mode

## Status: COMPLETE

## Description

An advanced workflow that lets users define multiple merge groups and execute them all in one operation. Each merge group has one keep variable and one or more merge variables. Users build up their full consolidation plan, review it as a summary table, then execute everything at once. This is designed for large-scale variable cleanup — e.g., consolidating an entire color scale.

## Goals/Objectives

- Enable designers to plan and execute complex, multi-group variable consolidation in a single session
- Prevent errors through conflict validation before execution
- Provide a clear overview of the entire merge plan before committing

## User Interface

- **Mode toggle:** A tab or toggle at the top of the plugin to switch between "Single Merge" and "Batch Mode".
- **Add merge group form:** Same keep/merge picker pattern as single merge, but with an "Add to batch" button instead of an immediate execute button. After adding, the form resets for the next group.
- **Batch summary table:** A scrollable table below the form showing all queued merge groups. Each row displays:
  - Keep variable name (with collection)
  - Merge variable names (comma-separated or as chips)
  - Reference count (populated after scanning)
  - A remove/delete button to remove that group from the batch
- **Scan all:** A "Scan all" button that runs the preview scan for every group in the batch at once, populating the reference counts in the table.
- **Execute all:** A primary "Merge all" button (disabled until scan is complete) that executes every merge group sequentially.
- **Results:** After execution, the table updates to show per-group results (references replaced, variables deleted) and a total summary at the bottom.

## Acceptance Criteria

- [ ] User can switch between single merge and batch mode
- [ ] User can add multiple merge groups to the batch queue
- [ ] Each group in the batch table shows keep variable, merge variables, and reference count
- [ ] User can remove individual groups from the batch
- [ ] "Scan all" populates reference counts for every group
- [ ] Conflict validation prevents execution if a variable appears as keep in one group and merge in another
- [ ] Conflict validation prevents the same variable from appearing as a merge target in multiple groups
- [ ] "Merge all" executes all groups and reports per-group and total results
- [ ] Batch state persists while switching tabs (not lost if user briefly checks single merge)
- [ ] Batch queue resets after successful execution with a "Start new batch" option

## Testing Approach

- Manual: Add 3 merge groups (e.g., gray/100→gray/200, gray/400→gray/500, blue/400→blue/500), scan all, execute, verify all replacements and deletions
- Manual: Add a group where keep=gray/200 and another where merge includes gray/200, verify conflict error is shown
- Manual: Add the same merge variable to two different groups, verify conflict error
- Manual: Remove a group from the batch, verify it's removed and no longer executed
- Manual: Execute a batch of 5 groups, verify per-group results in the table
- Manual: Switch to single merge tab and back, verify batch queue is preserved

## Dependencies

- 003: Variable Picker UI (picker component)
- 004: Scan & Preview Engine (reference counting, run for each group)
- 005: Bulk Replace & Auto-Delete Engine (execution, run for each group sequentially)
- 006: Single Merge Workflow (shares UI patterns and picker wiring)

## Technical Considerations

- Merge groups should execute sequentially (not in parallel) to avoid race conditions on node writes
- Conflict validation is a graph problem: build a set of all keep IDs and all merge IDs, check for intersection
- If one group fails mid-batch, the remaining groups should still be attempted — surface per-group success/failure
- Batch execution on very large files may take significant time — consider a progress indicator (e.g., "Executing group 2 of 5…")
- State management for the batch queue needs to be robust — consider a simple array of merge-group objects

## Subtasks

- [ ] Add mode toggle UI (Single Merge / Batch Mode tabs)
- [ ] Build "Add to batch" button and form reset flow
- [ ] Build batch summary table component (keep, merges, count, remove button per row)
- [ ] Implement batch queue state management (add group, remove group, clear)
- [ ] Implement "Scan all" — run scan engine for all groups, populate counts in table
- [ ] Implement conflict validation (keep vs. merge overlap, duplicate merge targets across groups)
- [ ] Surface conflict validation errors in the UI with clear messaging
- [ ] Implement "Merge all" — sequential execution of all groups via the replace engine
- [ ] Add per-group progress indicator during batch execution
- [ ] Build batch results view (per-group and total summary)
- [ ] Implement batch reset ("Start new batch")
- [ ] Preserve batch state across tab switches
