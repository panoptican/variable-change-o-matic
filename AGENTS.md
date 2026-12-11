# Agent Instructions

## Principles

- **Simplicity first:** build what is needed, minimal UI, focused functionality.
- **Reliability over speed:** 100% correct variable replacements matter more than fast execution. Zero missed bindings is the bar.
- **Figma-native:** work within Figma's conventions and Plugin API patterns.

## Stack

- Figma Plugin API (`api` 1.0.0), TypeScript, Preact with `@create-figma-plugin/ui`, built with `@create-figma-plugin/build` (`build/`).

## Guardrails

- **Manifest:** Edit `package.json["figma-plugin"]` and run `npm run build` rather than editing `manifest.json` directly.
- **Dynamic-page APIs:** Keep `src/` and `tests/` free of synchronous Figma APIs banned under `"documentAccess": "dynamic-page"` (use `*Async`, `page.loadAsync()`, `loadAllPagesAsync()` before `documentchange`), and keep `tests/fixture.ts` async-only so tests catch regressions.
- **Hidden instance children:** Keep `figma.skipInvisibleInstanceChildren = false` across the full gather, inspect, prepare, replace, and final audit lifecycle; restoring it early causes hidden instance sublayers to appear removed and throw on reads.

## Ship

- **Deploys by:** not deployed; the plugin is not published to the Figma Community. Run it as a development plugin: `npm run build`, then in Figma desktop use Plugins → Development → Import plugin from manifest and pick `manifest.json`.
- **Merge:** merge commits; `main` is the trunk.
- **Check live:** nothing is live; after `npm run build`, rerun the imported development plugin in Figma.
- **Checks:** `npm run build`, `npm run typecheck` and `npm test` before a pull request (build first: it generates the `*.css.d.ts` files typecheck needs). CI (`.github/workflows/checks.yml`) runs the same on Node 24 for pull requests and pushes to `main`.
