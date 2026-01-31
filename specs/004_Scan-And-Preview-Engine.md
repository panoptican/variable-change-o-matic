# 004: Scan & Preview Engine

## Status: COMPLETE

## Description

The engine that traverses every page and layer in the current Figma file, identifies all variable bindings, and returns a count of how many layers/properties reference a given set of variables. This powers the preview step that shows users what will change before they execute a merge.

## Goals/Objectives

- Give users confidence in what a merge operation will affect before they commit
- Produce accurate reference counts per variable across the entire file
- Perform fast enough to feel interactive (under a few seconds for typical files)

## User Interface

No standalone UI — this engine is called by the single merge and batch mode workflows, which display the results as reference counts next to each merge variable.

## Acceptance Criteria

- [ ] Scans all pages in the file, not just the current page
- [ ] Detects variable bindings on all property types: fills, strokes, text fills, spacing (padding, gap), corner radius, width/height, opacity, etc.
- [ ] Detects variable bindings inside component instances and variants
- [ ] Returns a map of variable ID → reference count
- [ ] Correctly counts a layer with the same variable bound to two different properties as two references
- [ ] Completes in under 5 seconds for a file with 10,000 layers
- [ ] Returns results to the UI via message passing

## Testing Approach

- Manual: Create a test file with known variable bindings (e.g., 3 layers using variable A on fill, 2 using it on stroke), run scan, verify counts match
- Manual: Add variable bindings inside a component instance, verify they are counted
- Manual: Add bindings on a secondary page, verify they are counted
- Manual: Test with a large file (5,000+ layers) to verify performance

## Dependencies

- 001: Project Setup (message passing)
- 002: Variable Data Layer (variable IDs to scan for)

## Technical Considerations

- Use `figma.root.findAll()` or iterate `figma.root.children` (pages) then recursively walk each page's node tree
- Variable bindings live on `node.boundVariables` — this is a map of property names to `VariableAlias` objects
- `boundVariables` can exist on fills, strokes, and other array properties (need to check each item in the array)
- For performance, consider batching the traversal or yielding to the main thread periodically to avoid freezing Figma
- `figma.skipInvisibleInstanceChildren = false` to ensure hidden instances are scanned

## Subtasks

- [ ] Implement full-file node traversal (all pages, recursive depth-first)
- [ ] Extract variable bindings from `boundVariables` on each node
- [ ] Handle array properties (fills, strokes) where each item may have a separate binding
- [ ] Aggregate counts into a `Map<variableId, number>`
- [ ] Send reference count results to UI via message passing
- [ ] Add progress indication support (optional: report scan progress for large files)
- [ ] Performance test and optimize for 10,000-layer files
