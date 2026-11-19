# Variable Change-o-Matic Constitution

> A Figma plugin that lets designers consolidate variables in bulk — pick the variable to keep, select one or more to merge into it, replace all references, and delete the merged variables.

**Version:** 1.0.0

---

## Ralph Wiggum

**Source:** https://github.com/fstandhartinger/ralph-wiggum
**Commit:** 22b6c3c4fad47d8e5a5824ac2093b8d58ab057ff
**Installed:** 2026-01-31

---

## Context Detection

**Ralph Loop Mode** (started by ralph-loop.sh):
- Focus on implementation — no unnecessary questions
- Pick highest priority incomplete spec
- Complete ALL acceptance criteria
- Test thoroughly
- Commit (don't push; Jason pushes or asks for it)
- Output `<promise>DONE</promise>` ONLY when 100% complete

**Interactive Mode** (normal conversation):
- Be helpful and conversational
- Guide decisions, create specs
- Explain Ralph loop when ready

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

The agent discovers work dynamically from:
1. **specs/ folder** — Primary source, incomplete `.md` files with ticket structure
2. **IMPLEMENTATION_PLAN.md** — If it exists

Each spec MUST have testable acceptance criteria.

### Re-Verification Mode

When all specs appear complete:
1. Randomly pick a completed spec
2. Strictly re-verify ALL acceptance criteria
3. Fix any regressions found
4. Only output `<promise>DONE</promise>` if quality confirmed

---

## Running Ralph

```bash
# Claude Code
./scripts/ralph-loop.sh

# With iteration limit
./scripts/ralph-loop.sh 20
```

---

## Completion Signal

When a spec is 100% complete:
1. All acceptance criteria verified
2. Tests pass
3. Changes committed (not pushed)
4. Output: `<promise>DONE</promise>`
