# Implementation Plan

> Auto-generated breakdown of specs into tasks.
> Delete this file to return to working directly from specs.

## Priority Tasks

- [ ] [HIGH] Initialize Node.js project with package.json, TypeScript, and esbuild - from spec 001
- [ ] [HIGH] Create Figma plugin manifest.json - from spec 001
- [ ] [HIGH] Create main thread entry (code.ts) that shows UI - from spec 001
- [ ] [HIGH] Create UI iframe scaffold (ui.html + ui.ts) with message passing - from spec 001
- [ ] [HIGH] Set up build pipeline (esbuild) with source maps - from spec 001
- [ ] [HIGH] Define shared TypeScript types for variable data - from spec 002
- [ ] [HIGH] Implement variable loader: read all collections/variables via Figma API - from spec 002
- [ ] [HIGH] Serialize and send variable data to UI iframe - from spec 002
- [ ] [HIGH] Build variable picker UI component with collection grouping - from spec 003
- [ ] [HIGH] Add search/filter, single-select, multi-select, type filtering to picker - from spec 003
- [ ] [HIGH] Add color swatches for COLOR variables - from spec 003
- [ ] [HIGH] Implement scan engine: traverse all pages, detect all variable bindings - from spec 004
- [ ] [HIGH] Return variable ID → reference count map to UI - from spec 004
- [ ] [HIGH] Implement bulk replace engine: swap variable bindings across all pages - from spec 005
- [ ] [HIGH] Implement auto-delete of merged variables after replacement - from spec 005
- [ ] [HIGH] Add type-compatibility enforcement for merge operations - from spec 005
- [ ] [MEDIUM] Build single merge workflow UI: keep picker → merge picker → preview → execute - from spec 006
- [ ] [MEDIUM] Show preview with reference counts, results summary after merge - from spec 006
- [ ] [MEDIUM] Add batch mode: toggle single/batch, add multiple merge groups - from spec 007
- [ ] [MEDIUM] Batch table UI with keep/merge/counts, remove groups, conflict validation - from spec 007
- [ ] [MEDIUM] "Scan all" and "Merge all" batch operations - from spec 007
- [ ] [LOW] Type mismatch prevention and validation error messages - from spec 008
- [ ] [LOW] Batch conflict detection with specific error messages - from spec 008
- [ ] [LOW] Empty state, zero-reference display, friendly API error messages - from spec 008
- [ ] [LOW] Ensure no unhandled exceptions crash the UI - from spec 008

## Completed

