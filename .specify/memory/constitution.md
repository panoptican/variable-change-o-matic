# Variable Change-o-Matic Constitution

> A Figma plugin that lets designers consolidate variables in bulk — pick the variable to keep, select one or more to merge into it, replace all references, and delete the merged variables.

**Version:** 1.0.0

---

## Core Principles

### I. Simplicity First
Build exactly what's needed, nothing more. Minimal UI, focused functionality. Every line of code should justify its existence.

### II. Reliability Over Speed
100% correct variable replacements matter more than fast execution. Zero missed bindings is the bar. If it's slow but correct, that's acceptable. If it's fast but misses references, that's a failure.

### III. Figma-Native
Work within Figma's conventions and Plugin API patterns. Don't fight the platform.

---

## Technical Stack

- **Platform:** Figma Plugin API (manifest `api` 1.0.0)
- **Language:** TypeScript
- **UI:** Preact with `@create-figma-plugin/ui`, in the plugin iframe
- **Build:** `@create-figma-plugin/build` (`npm run build`, output in `build/`); `npm test` runs the tests
- **Target:** Figma desktop and web

---

## Work Items

Work is described in `specs/` (incomplete `.md` files with ticket structure) and summarized in `IMPLEMENTATION_PLAN.md`.

Each spec MUST have testable acceptance criteria.
