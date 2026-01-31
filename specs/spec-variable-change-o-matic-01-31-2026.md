# Variable Change-o-Matic

A Figma plugin that lets designers consolidate Figma variables in bulk — pick the variable you want to keep, select one or more variables to merge into it, and the plugin replaces all references and deletes the merged variables. Eliminates the tedious, error-prone manual work of updating variable bindings one layer at a time.

## Background

### Context

Figma's native Variables feature allows designers to bind design properties (colors, spacing, typography values, etc.) to named variables. Over time, variable collections accumulate cruft: duplicate variables, deprecated tokens, renamed conventions, or variables from merged libraries that need consolidation.

Today, replacing one variable with another across a file requires manually selecting each layer that references it and re-binding it to the replacement. When consolidating multiple duplicates or deprecated variables into a single canonical one, this work multiplies. For files with hundreds or thousands of layers, this is impractical. Designers either avoid the cleanup entirely (letting inconsistency grow) or spend hours on mechanical clicking.

There is no native Figma feature for bulk variable replacement. Existing plugins in the ecosystem focus on token export/import or variable creation — not on the specific workflow of merging one variable's usages into another.

### Audience

**Primary: UI/UX Designers** who work in Figma daily and maintain files with significant variable usage. These are typically mid-to-senior designers or design system contributors who understand Figma Variables and feel the pain of manual cleanup.

They benefit by reclaiming hours of manual rebinding work and by being able to confidently consolidate variables without worrying about missed references.

### Problem Statements

- Replacing all usages of one Figma variable with another requires manually visiting every bound layer — there is no bulk operation.
- Designers avoid variable cleanup because the manual effort is disproportionate to the perceived value, leading to accumulating cruft.
- When consolidating or renaming variables, it is easy to miss references, leaving the file in an inconsistent state.
- The lack of tooling for this workflow discourages good variable hygiene and makes design system maintenance harder.

## Hypothesis

If designers can select a canonical variable and merge multiple deprecated or duplicate variables into it in a single bulk operation, they will maintain cleaner variable collections, consolidate duplicates more frequently, and spend significantly less time on mechanical rebinding work. This will improve both designer productivity and the consistency of design files.

## Success Criteria

- **Time saved:** A variable replacement that would take 15+ minutes manually can be completed in under 30 seconds using the plugin.
- **User satisfaction:** Positive ratings and reviews on the Figma Community plugin page (4+ stars).
- **Completeness:** The plugin correctly replaces 100% of variable references in a file with zero missed bindings, including across multiple merge groups in batch mode.
- **Adoption:** Organic growth via Figma Community — measurable installs and repeat usage (users returning to the plugin within 30 days).

## Requirements

### Core Functionality

- **Keep variable picker:** User can browse and select the variable they want to keep (the canonical one) from any collection in the current file.
- **Merge variable picker (multi-select):** User can select one or more variables to merge into the kept variable. Each must be type-compatible with the keep variable (e.g., color variables can only be merged with other color variables). Multi-select allows consolidating several duplicates in a single operation.
- **Scan & preview:** Before executing, the plugin scans the entire file and displays a count of how many layers/properties reference the selected merge variables, giving the user confidence in what will change.
- **Bulk replace:** On confirmation, the plugin replaces all references to every selected merge variable with the keep variable across every page and layer in the file.
- **Auto-delete merged variables:** After replacement, the merged variables are deleted automatically since they are no longer referenced anywhere.
- **Batch mode:** User can define multiple merge groups before executing. Each group has one keep variable and one or more merge variables. For example: merge gray/100 and gray/300 into gray/200, merge gray/400 into gray/500, merge blue/400 and blue/600 into blue/500 — all queued up and executed in one go. This lets designers plan an entire collection consolidation and run it as a single operation.

### User Experience

- The plugin UI supports two workflows: **single merge** (pick one keep variable and its merge targets, execute immediately) and **batch mode** (build up a list of merge groups, review the full plan, then execute all at once).
- In batch mode, the UI displays a summary table of all queued merge groups — each row showing the keep variable, the merge variables, and a reference count.
- Variable pickers should support search/filter by name to handle files with large variable collections.
- Variable pickers should support search/filter by name to handle files with large variable collections.
- The plugin should provide clear feedback on completion: how many replacements were made per merge group, total replacements, and confirmation that all merged variables were deleted.
- Errors (e.g., type mismatch, variable in use by styles) should be surfaced clearly before execution.
- In batch mode, the plugin must validate that no variable appears as both a keep variable in one group and a merge variable in another (circular conflict). Surface these conflicts before allowing execution.

### Technical

- Must work with all variable types supported by Figma's Plugin API (COLOR, FLOAT, STRING, BOOLEAN).
- Must traverse all pages in the file, not just the current page.
- Must handle variables bound to any property type (fills, strokes, text, spacing, corner radius, etc.).
- Must handle variables used inside component instances and variants.
- Performance should be acceptable for files with up to 10,000 layers.

## Non-requirements

- **Bidirectional sync with code:** This plugin operates entirely within Figma. No external sync.
- **Theme or mode management:** The plugin does not create, edit, or manage variable modes. It replaces references regardless of mode.
- **Team collaboration features:** No shared workflows, approval processes, or multi-user coordination.
- **CI/CD integration:** No webhooks, APIs, or automated pipeline support.
- **Variable creation:** The plugin does not create new variables — it only remaps existing references.
- **Batch operations across multiple files:** Scope is a single Figma file at a time.
- **Undo:** Figma's native undo stack should handle reverting changes. The plugin does not need its own undo system.

## Tradeoffs and concerns

*Especially from engineering, what hard decisions will we have to make in order to implement this solution? What future problems might we have to solve because we chose to implement this?*
