# 002: Variable Data Layer

## Status: COMPLETE

## Description

Build the data layer that reads all variables and variable collections from the current Figma file, models them in a typed data structure, and sends them to the UI. This is the foundation that all pickers, scanners, and replace logic depend on.

## Goals/Objectives

- Provide a complete, typed inventory of every variable in the file
- Organize variables by collection and type so the UI can group and filter them
- Establish the data contract between main thread and UI for variable information

## User Interface

No direct UI in this ticket. This ticket produces the data that the Variable Picker (ticket 003) will render.

## Acceptance Criteria

- [ ] All variables across all collections in the file are loaded
- [ ] Each variable includes: id, name, collection name, variable type (COLOR, FLOAT, STRING, BOOLEAN), and current values per mode
- [ ] Variables are grouped by collection
- [ ] Data is serialized and sent to the UI via message passing
- [ ] Type definitions are shared between main thread and UI code

## Testing Approach

- Manual: Open a Figma file with multiple collections and variable types, run the plugin, verify all variables appear in console logs on the UI side
- Manual: Test with a file that has 0 variables — verify graceful empty state
- Manual: Test with a file that has 500+ variables — verify no timeout or truncation

## Dependencies

- 001: Project Setup (message passing infrastructure)

## Technical Considerations

- Use `figma.variables.getLocalVariables()` and `figma.variables.getLocalVariableCollections()` from the Plugin API
- Variable objects cannot be sent directly to the UI iframe — they must be serialized to plain objects
- Keep the serialized payload minimal (id, name, collection, resolvedType) to avoid large message sizes
- Type-compatibility checking (needed later for merge validation) should be derivable from the `resolvedType` field

## Subtasks

- [ ] Define TypeScript interfaces for serialized variable and collection data (`PluginVariable`, `PluginCollection`)
- [ ] Write main-thread function to load all variables and collections from the Figma API
- [ ] Serialize variables into plain objects grouped by collection
- [ ] Send serialized data to UI via `figma.ui.postMessage`
- [ ] Receive and store variable data on the UI side
- [ ] Add a refresh mechanism so the UI can request a re-scan (e.g., if user creates variables while plugin is open)
