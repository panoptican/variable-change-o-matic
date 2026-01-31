# 001: Project Setup & Plugin Scaffold

## Status: COMPLETE

## Description

Set up the Figma plugin project from scratch — manifest, build tooling, UI shell, and development workflow. This ticket produces a working plugin skeleton that opens a panel in Figma with an empty UI, ready for feature development.

## Goals/Objectives

- Establish a maintainable project structure with modern tooling
- Produce a plugin that can be loaded in Figma during development
- Set up the communication bridge between the plugin sandbox (main thread) and the UI (iframe)

## User Interface

The initial UI is an empty plugin panel at a fixed size (e.g., 320×480). No functional UI elements yet — just the shell that future tickets will populate.

## Acceptance Criteria

- [ ] Plugin loads in Figma via "Import plugin from manifest"
- [ ] Plugin opens a panel with a blank UI
- [ ] Message passing between main thread and UI iframe works (send a ping, receive a pong)
- [ ] Build command produces bundled output
- [ ] Source maps work for debugging in Figma's dev console

## Testing Approach

- Manual: Import the plugin in Figma, run it, verify the panel opens
- Manual: Verify console logs confirm message passing between main thread and UI

## Dependencies

- None (this is the foundation)

## Technical Considerations

- Use TypeScript for both main thread and UI code
- Use a bundler (esbuild or Vite) for the UI iframe
- Figma plugin manifest v3 (`manifest.json` with `editorType`, `api`, `main`, `ui`)
- UI runs in an iframe — communication via `figma.ui.postMessage` / `parent.postMessage`
- Consider using a lightweight UI framework (Preact or vanilla) to keep bundle size small

## Subtasks

- [ ] Initialize project with `package.json`, `tsconfig.json`, and dependency installation
- [ ] Create `manifest.json` with plugin metadata and entry points
- [ ] Set up bundler config for main thread (`code.ts`) and UI (`ui.html` + `ui.ts`)
- [ ] Create main thread entry point (`code.ts`) that opens the UI panel
- [ ] Create UI entry point (`ui.html` + `ui.ts`) with basic shell markup
- [ ] Implement message-passing utility (typed messages between main and UI)
- [ ] Add build and dev scripts to `package.json`
- [ ] Verify end-to-end: plugin loads, panel opens, messages pass
