# 003: Variable Picker UI Component

## Status: COMPLETE

## Description

A reusable UI component that lets users browse, search, and select variables from the current file. Used in both single merge and batch mode workflows — once for picking the "keep" variable and once (with multi-select) for picking "merge" variables.

## Goals/Objectives

- Provide a fast, intuitive way to find and select variables in files with large collections
- Support both single-select (keep variable) and multi-select (merge variables) modes
- Enforce type-compatibility filtering so users can only select valid merge targets

## User Interface

- **Layout:** A dropdown/popover-style component that expands to show a scrollable list of variables
- **Grouping:** Variables are grouped by collection, with collection names as section headers
- **Search:** A text input at the top filters the list in real time by variable name (case-insensitive substring match)
- **Selection:**
  - In single-select mode, clicking a variable selects it and closes the picker
  - In multi-select mode, each variable has a checkbox; a "Done" button confirms the selection
- **Type filtering:** When a keep variable is already selected, the merge picker only shows variables of the same type
- **Visual:** Each variable row shows the variable name and a type indicator (color swatch for COLOR, icon/label for others)

## Acceptance Criteria

- [ ] Picker displays all variables grouped by collection
- [ ] Search filters variables by name in real time
- [ ] Single-select mode: selecting a variable returns it and closes the picker
- [ ] Multi-select mode: user can check multiple variables and confirm with a button
- [ ] When a type filter is active, only variables of that type are shown
- [ ] COLOR variables display a color swatch preview
- [ ] Picker handles 500+ variables without noticeable lag
- [ ] Selected variables display clearly in the parent form (name + collection)

## Testing Approach

- Manual: Open in a file with multiple collections and types, verify grouping and filtering
- Manual: Search for a variable by partial name, verify results narrow correctly
- Manual: Select a COLOR keep variable, verify the merge picker hides FLOAT/STRING/BOOLEAN variables
- Manual: Multi-select 5+ variables, verify all appear in the selection summary
- Manual: Test with a file with 0 variables, verify empty state message

## Dependencies

- 002: Variable Data Layer (provides the variable data to display)

## Technical Considerations

- Keep the component stateless/controlled — parent passes in variable data and receives selection callbacks
- Virtualize the list if performance is an issue with 500+ variables (or use simple CSS overflow scrolling if fast enough)
- Color swatch rendering: use the variable's resolved COLOR value in the default mode

## Subtasks

- [ ] Create the picker container component with open/close toggle
- [ ] Implement collection-grouped variable list rendering
- [ ] Add search/filter input with real-time filtering logic
- [ ] Implement single-select mode (click to select, close picker)
- [ ] Implement multi-select mode (checkboxes + confirm button)
- [ ] Add type-filter prop to restrict displayed variables by `resolvedType`
- [ ] Render color swatch for COLOR type variables
- [ ] Display selected variable(s) summary in the parent form
- [ ] Handle empty state (no variables, no search results)
