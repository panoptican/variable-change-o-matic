# 005: Bulk Replace & Auto-Delete Engine

## Status: COMPLETE

## Description

The core engine that performs the actual variable replacement. Given a keep variable and one or more merge variables, it traverses the entire file, rebinds every reference from a merge variable to the keep variable, and then deletes the merge variables. This engine is used by both single merge and batch mode.

## Goals/Objectives

- Replace 100% of variable references with zero missed bindings
- Delete merged variables after replacement so the collection is cleaned up
- Handle all property types and node types that support variable bindings
- Work reliably across all variable types (COLOR, FLOAT, STRING, BOOLEAN)

## User Interface

No standalone UI — this engine is called by the single merge and batch mode workflows, which handle confirmation and results display.

## Acceptance Criteria

- [ ] All references to merge variables are replaced with the keep variable across all pages
- [ ] Replacement works for all property types: fills, strokes, text fills, spacing, corner radius, width, height, opacity, visibility, etc.
- [ ] Replacement works inside component instances and variants
- [ ] After replacement, merge variables are deleted via the Plugin API
- [ ] The engine returns a results summary: replacements made per merge variable, total replacements, variables deleted
- [ ] Type-compatibility is enforced — the engine refuses to replace if types don't match
- [ ] A single merge group (one keep + N merge variables) executes atomically
- [ ] Works correctly for files with up to 10,000 layers

## Testing Approach

- Manual: Bind a variable to fills on 5 layers, merge it into another, verify all 5 layers now reference the keep variable
- Manual: Bind a variable to stroke, spacing, and corner radius on different layers, merge, verify all replaced
- Manual: Bind a variable inside a component instance, merge, verify replaced
- Manual: After merge, verify the source variable no longer exists in the variables panel
- Manual: Attempt to merge a COLOR into a FLOAT, verify rejection

## Dependencies

- 001: Project Setup (message passing)
- 002: Variable Data Layer (variable IDs and type info)
- 004: Scan & Preview Engine (shares traversal logic)

## Technical Considerations

- Replacement uses `node.setBoundVariable(property, variableId)` for simple properties
- For fill/stroke arrays, need to use `node.setBoundVariable({field: 'fills', index: N}, variableId)` syntax
- Deletion uses `figma.variables.getVariableById(id)` then `.remove()`
- Share the node traversal logic with the Scan engine (ticket 004) to avoid duplication
- Consider extracting a shared `walkAllNodes` utility used by both scan and replace
- If a merge variable is referenced by a style (not just a layer), deletion may fail — need to handle this edge case

## Subtasks

- [ ] Extract shared node traversal utility from scan engine (or build it here and share back)
- [ ] Implement single-variable replacement: given a node with a merge variable binding, rebind it to the keep variable
- [ ] Handle replacement for simple properties (e.g., opacity, cornerRadius)
- [ ] Handle replacement for indexed array properties (fills[0], strokes[1], etc.)
- [ ] Implement merge-group execution: loop through all merge variables, replace all references, then delete
- [ ] Build results summary (replacements per variable, total, deletions)
- [ ] Add type-compatibility check before execution
- [ ] Implement variable deletion after successful replacement
- [ ] Handle edge case: variable referenced by a paint style (surface error, skip deletion)
