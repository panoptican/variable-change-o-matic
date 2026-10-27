# 010: CRITICAL - Fix Array Property Binding Replacement

## Status: PARTIAL — supported arrays fixed; unsupported references stop safely

> Current reconciliation (2026-10-16): Paints, effects, layout grids, and their local styles use payload-level bindings. Compact node summary arrays are not treated as indices. Text-range and component-property references remain a deliberate safe stop; this does not claim full replacement support for every array.
> The remaining description and pseudocode below are the original backlog record, not current implementation evidence.

## Priority: P0 (Blocker)

## Description

The `replaceSimpleBindings()` function detects array bindings but then calls `node.setBoundVariable(prop, keepVar)` which replaces the *entire array binding* instead of individual array items. This silently fails for most array properties.

## Current Behavior

**In src/replace.ts:138-157:**
```typescript
if (Array.isArray(binding)) {
  for (const item of binding) {
    if (item && typeof item === "object" && "id" in item && mergeIds.has(item.id)) {
      try {
        (node as any).setBoundVariable(prop, keepVar);  // ⚠️ Wrong!
        replaced++;
        recordHit(perVariable, item.id);
      } catch (_) { /* skip */ }
    }
  }
}
```

## Problem

1. For fills: `node.fills = [fill1, fill2, fill3]` where `fill2` has a bound variable
2. Code loops through the array, finds `fill2` needs replacement
3. Calls `node.setBoundVariable('fills', keepVar)` — this tries to replace the **entire fills array binding**, not just `fill2`
4. The call fails (caught silently by `catch (_)`)
5. User sees "Replaced 0 references" when they expected "Replaced 1 reference"

## Expected Behavior

When an array property has bindings:
1. Detect which array items need replacement (e.g., `fills[1]`)
2. Replace only those specific items using indexed field syntax
3. Leave other array items untouched

## Root Cause Analysis

Figma's Plugin API requires indexed access for array properties:

**Wrong:**
```typescript
node.setBoundVariable('fills', variable); // Replaces entire array binding
```

**Correct:**
```typescript
// Replace fills[1] specifically
node.fills = node.fills.map((fill, i) => {
  if (i === 1 && needsReplacement(fill)) {
    return figma.variables.setBoundVariableForPaint(fill, 'color', variable);
  }
  return fill;
});
```

## Technical Implementation

### Option A: Reconstruct the array
```typescript
if (Array.isArray(binding)) {
  const arr = (node as any)[prop];
  let changed = false;
  const newArr = arr.map((item: any, index: number) => {
    const boundVar = binding[index];
    if (boundVar && typeof boundVar === "object" && "id" in boundVar && mergeIds.has(boundVar.id)) {
      changed = true;
      replaced++;
      recordHit(perVariable, boundVar.id);

      // Reconstruct the item with new binding
      if (prop === 'fills' || prop === 'strokes') {
        return figma.variables.setBoundVariableForPaint(item, 'color', keepVar);
      } else if (prop === 'effects') {
        // Handle effect bindings
        return figma.variables.setBoundVariableForEffect(item, 'color', keepVar);
      }
      // ... other cases
    }
    return item;
  });

  if (changed) {
    (node as any)[prop] = newArr;
  }
}
```

### Option B: Use indexed setBoundVariable (if API supports it)
```typescript
if (Array.isArray(binding)) {
  binding.forEach((item, index) => {
    if (item && typeof item === "object" && "id" in item && mergeIds.has(item.id)) {
      try {
        (node as any).setBoundVariable({ field: prop, index }, keepVar);
        replaced++;
        recordHit(perVariable, item.id);
      } catch (e) {
        console.warn(`Failed to replace ${prop}[${index}]:`, e);
      }
    }
  });
}
```

## Affected Properties

Array properties that can have variable bindings:
- `fills` (paint array, color/opacity bindings)
- `strokes` (paint array, color/opacity bindings)
- `effects` (effect array, color/radius/offset/spread bindings)
- `layoutGrids` (grid array, color/offset bindings)

## Acceptance Criteria

- [ ] A node with 3 fills, where fill[1] has a merge variable binding, correctly replaces only fill[1]
- [ ] A node with 2 strokes, where both have merge variable bindings, replaces both correctly
- [ ] A node with 4 effects (2 drop shadows, 2 inner shadows), where effect[2] has a merge variable, replaces it
- [ ] The scan count and replace count match for array property bindings
- [ ] No silent failures — if replacement fails, it's logged or reported to the user

## Testing Approach

1. **Test fills array:**
   - Create a rectangle with 3 fills
   - Bind fill[0] to `blue-500`, fill[2] to `red-500`
   - Merge `blue-500` and `red-500` into `primary-color`
   - Verify both fills are replaced

2. **Test effects array:**
   - Create a rectangle with 2 drop shadows
   - Bind shadow[0].color to `shadow-dark`, shadow[1].color to `shadow-light`
   - Merge both into `shadow-color`
   - Verify both effects are replaced

3. **Test mixed array:**
   - Create a rectangle with 2 fills: one bound, one unbound
   - Merge the bound variable
   - Verify only the bound fill changes, unbound fill stays the same

## Dependencies

- Spec 005: Bulk Replace & Auto-Delete Engine
- Issue #009: Gradient Stop Replacement (similar reconstruction pattern)

## Technical Considerations

- Paint objects are immutable — need full reconstruction
- Effect objects are immutable — need full reconstruction
- LayoutGrid objects are immutable — need full reconstruction
- Each property type needs specific handling (fills vs effects vs grids)
- Need to preserve all non-binding properties during reconstruction

## Edge Cases

1. **Empty array:** `node.fills = []` should not crash
2. **Null items:** `node.fills = [null, paint, null]` should handle nulls
3. **Unbound items:** `node.fills = [paint1, paint2]` where neither is bound should not change
4. **Mixed bound/unbound:** Some items bound, some not — only replace bound ones

## Related Issues

- Issue #009: Gradient Stop Replacement
- Issue #011: Silent Error Swallowing (these errors are currently hidden)
