# 013: HIGH - Fix Type Safety Issues

## Status: PARTIAL — merge path typed and checked

> Current reconciliation (2026-10-16): The merge path no longer uses as any. Shared typed reference enumeration replaces incorrect paint/gradient guards; official locked typings validate the source. Older loader/picker code is outside this bounded safety pass. See merge-safety-verification.md.
> The remaining description and pseudocode below are the original backlog record, not current implementation evidence.

## Priority: P1 (High)

## Description

The codebase extensively uses `(node as any)`, `(alias as any)`, and other unsafe type casts to bypass TypeScript's type system. This is a maintenance hazard that will cause silent runtime failures if the Figma Plugin API changes.

## Current Behavior

**Pervasive unsafe casts throughout src/replace.ts:**

```typescript
// Line 28
const bv = (node as any).boundVariables;

// Line 48
const alias = (paint as any)[field];
recordHit(perVariable, (alias as any).id);

// Line 95
(node as FrameNode).layoutGrids = arr;

// Line 102
(node as FrameNode).layoutGrids = arr;

// Line 120
const bv = (node as any).boundVariables;
(node as any).setBoundVariable(prop, keepVar);

// And many more...
```

## Problem

1. **No compile-time safety:** TypeScript can't catch API mismatches
2. **Runtime failures are silent:** If Figma changes the API, these casts will break at runtime
3. **Maintenance burden:** Future developers don't know which casts are safe vs unsafe
4. **False confidence:** Code compiles successfully but is actually fragile

**Specific example of incorrect cast:**
```typescript
(node as FrameNode).layoutGrids = arr;
```

`layoutGrids` exists on `FrameMixin`, not `FrameNode` specifically. The correct type is:
```typescript
(node as FrameMixin).layoutGrids = arr;
```

But `FrameMixin` is a mixin type that doesn't exist at runtime, so this needs a union:
```typescript
(node as FrameNode | ComponentNode | InstanceNode).layoutGrids = arr;
```

## Expected Behavior

1. Use proper type guards instead of `as any`
2. Use union types instead of overly broad casts
3. Use the official `@figma/plugin-typings` definitions correctly
4. Only cast when absolutely necessary, with comments explaining why

## Technical Implementation

### Step 1: Add type guard utilities

**Create src/type-guards.ts:**
```typescript
export function hasLayoutGrids(node: SceneNode): node is FrameNode | ComponentNode | InstanceNode {
  return 'layoutGrids' in node;
}

export function hasFills(node: SceneNode): node is GeometryMixin {
  return 'fills' in node;
}

export function hasStrokes(node: SceneNode): node is GeometryMixin {
  return 'strokes' in node;
}

export function hasEffects(node: SceneNode): node is SceneNode & { effects: readonly Effect[] } {
  return 'effects' in node;
}

export function hasBoundVariables(node: SceneNode): node is SceneNode & { boundVariables: { [field: string]: VariableAlias | VariableAlias[] } } {
  return 'boundVariables' in node;
}

export function isBoundVariableAlias(value: unknown): value is VariableAlias {
  return typeof value === 'object' && value !== null && 'id' in value && 'type' in value;
}
```

### Step 2: Refactor replace.ts to use type guards

**Before:**
```typescript
const bv = (node as any).boundVariables;
if (!bv) return;
```

**After:**
```typescript
if (!hasBoundVariables(node)) return;
const bv = node.boundVariables;
```

**Before:**
```typescript
(node as FrameNode).layoutGrids = arr;
```

**After:**
```typescript
if (hasLayoutGrids(node)) {
  node.layoutGrids = arr;
}
```

### Step 3: Properly type variable bindings

**Create src/types.ts:**
```typescript
// Extend the plugin API types with better type safety
export type BoundVariableProperty =
  | 'fills'
  | 'strokes'
  | 'effects'
  | 'layoutGrids'
  | 'topLeftRadius'
  | 'topRightRadius'
  | 'bottomLeftRadius'
  | 'bottomRightRadius'
  | 'opacity'
  | 'width'
  | 'height'
  // ... all bindable properties

export type NodeWithBindableProperty<T extends BoundVariableProperty> =
  T extends 'fills' | 'strokes' ? GeometryMixin :
  T extends 'effects' ? SceneNode & { effects: readonly Effect[] } :
  T extends 'layoutGrids' ? FrameNode | ComponentNode | InstanceNode :
  // ... map each property to its node types
  SceneNode;

export function canBindProperty<T extends BoundVariableProperty>(
  node: SceneNode,
  property: T
): node is NodeWithBindableProperty<T> {
  return property in node;
}
```

### Step 4: Remove unsafe paint/effect casts

**Before:**
```typescript
const alias = (paint as any)[field];
if (alias && typeof alias === "object" && "id" in alias && mergeIds.has((alias as any).id)) {
  // ...
}
```

**After:**
```typescript
const aliasValue = (paint as Record<string, unknown>)[field];
if (isBoundVariableAlias(aliasValue) && mergeIds.has(aliasValue.id)) {
  // ...
}
```

### Step 5: Audit all `as any` casts

Run a comprehensive audit:
```bash
grep -n "as any" src/*.ts
```

For each occurrence:
1. Determine if it's truly necessary
2. If yes, replace with a narrower cast and add a comment explaining why
3. If no, refactor to use type guards

## Acceptance Criteria

- [ ] Zero `as any` casts remain in src/replace.ts
- [ ] All type guards are properly implemented with accurate type predicates
- [ ] The code compiles with no TypeScript errors
- [ ] All existing functionality still works (no regressions)
- [ ] When hovering over a variable in VSCode, TypeScript shows the correct type (not `any`)

## Testing Approach

1. **Compile-time validation:**
   - Run `tsc --noUnusedLocals --strict` and fix all errors
   - Enable `strictNullChecks` and `strictPropertyInitialization`

2. **Runtime validation:**
   - Run full manual test suite (all workflows)
   - Verify no type-related crashes occur

3. **Type guard validation:**
   - Create test nodes without certain properties
   - Verify type guards correctly return false
   - Example: `TextNode` doesn't have `fills`, verify `hasFills(textNode)` returns false... wait, it does have fills. Verify logic is correct.

## Dependencies

- None (this is a refactoring task)

## Technical Considerations

- Figma's Plugin API types are sometimes incomplete or incorrect
- Some casts may be necessary due to API limitations
- Balance between type safety and pragmatism (don't over-engineer)
- Consider using `unknown` instead of `any` for unsafe casts (forces explicit checking)

## Performance Impact

Type guards have zero runtime cost if inlined by the compiler. This is a pure refactoring with no performance implications.

## Breaking Changes

None — this is an internal refactoring with no API changes.

## Related Issues

- Issue #012: Stale Variable References (better typing makes validation easier)
- Issue #010: Array Property Binding (proper types make array handling clearer)

## Long-term Benefits

1. **Easier maintenance:** New developers understand the code better
2. **Faster debugging:** Type errors caught at compile-time, not runtime
3. **Safer refactoring:** TypeScript catches breaking changes during refactors
4. **Better IDE support:** Autocomplete and inline docs work correctly
