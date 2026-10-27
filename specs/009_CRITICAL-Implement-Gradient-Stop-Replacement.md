# 009: CRITICAL - Implement Gradient Stop Replacement

## Status: IMPLEMENTED — native gradient verification passed

> Current reconciliation (2026-10-16): Gradient stop color bindings now use ColorStop.boundVariables.color, with all four gradient types covered by automated tests. The historical API examples below are invalid; stop position bindings are not part of the public API. Native rendering verification is tracked in merge-safety-verification.md.
> The remaining description and pseudocode below are the original backlog record, not current implementation evidence.

## Priority: P0 (Blocker)

## Description

The scan engine correctly identifies variable bindings in gradient stops (colors and positions), but the replace engine explicitly skips them with a comment "skip for now as this is an edge case." This violates the core principle that 100% of variable references must be replaced.

## Current Behavior

**In src/scan.ts:86-91:**
```typescript
if (Array.isArray(paint.gradientStops)) {
  for (const stop of paint.gradientStops) {
    if (stop.color && typeof stop.color === "object" && "id" in stop.color) {
      counts.set(stop.color.id, (counts.get(stop.color.id) || 0) + 1);
    }
  }
}
```

**In src/replace.ts:43-45:**
```typescript
if (paint.gradientStops && Array.isArray(paint.gradientStops)) {
  // Gradient paints need full reconstruction — skip for now as this is an edge case
}
```

## Problem

1. Scan counts gradient stop bindings
2. Preview shows "12 references" (including gradient stops)
3. Replace executes and replaces 10 references (skips 2 gradient stops)
4. User is shown "Replaced 10 references" but expected 12
5. The merge variables still exist in the file (bound to gradient stops)
6. Attempting to delete them fails or leaves orphaned bindings

## Expected Behavior

When a gradient stop has a variable binding:
1. Scan counts it ✅ (already works)
2. Replace updates it with the keep variable ❌ (needs implementation)
3. The gradient stop now references the keep variable
4. The count shown matches reality

## Technical Implementation

Gradient paints need full reconstruction because Figma's Plugin API doesn't allow direct mutation of gradient stops. The correct approach:

```typescript
if (paint.gradientStops && Array.isArray(paint.gradientStops)) {
  let changed = false;
  const newStops = paint.gradientStops.map(stop => {
    if (stop.color && typeof stop.color === "object" && "id" in stop.color) {
      if (mergeIds.has(stop.color.id)) {
        changed = true;
        replaced++;
        recordHit(perVariable, stop.color.id);
        return {
          ...stop,
          color: figma.variables.setBoundVariableForPaint(
            { r: 0, g: 0, b: 0, a: 1 }, // dummy value
            'color',
            keepVar
          ) as RGBA
        };
      }
    }
    return stop;
  });

  if (changed) {
    // Reconstruct the paint with new stops
    const newPaint = {
      ...paint,
      gradientStops: newStops
    };
    arr[i] = newPaint;
  }
}
```

**Alternative approach using Figma's recommended API:**
```typescript
// For each gradient stop that needs updating
const updatedPaint = figma.variables.setBoundVariableForPaint(
  paint,
  { field: 'gradientStops', index: stopIndex, subfield: 'color' },
  keepVar
);
```

## Acceptance Criteria

- [ ] A gradient with 3 stops, where stop 0 and stop 2 have variable bindings to merge variables, both get replaced
- [ ] The scan count and replace count match for gradient stop bindings
- [ ] After replacement, the gradient visually renders correctly (no broken colors)
- [ ] If a gradient stop references both a merge variable AND the keep variable, no error occurs
- [ ] Works for all gradient types: LINEAR, RADIAL, ANGULAR, DIAMOND

## Testing Approach

1. Create a linear gradient fill with 3 stops
2. Bind stop 0 color to variable `red-500`
3. Bind stop 2 color to variable `red-600`
4. Set keep variable to `primary-red`, merge variables to `red-500` and `red-600`
5. Execute merge
6. Verify both gradient stops now reference `primary-red`
7. Verify the gradient visually looks correct
8. Verify `red-500` and `red-600` can be deleted without errors

## Dependencies

- Spec 005: Bulk Replace & Auto-Delete Engine
- Figma Plugin API: `figma.variables.setBoundVariableForPaint` with gradient stop field syntax

## Technical Considerations

- Gradient stops are part of paint objects, which are immutable in Figma's API
- Full paint reconstruction is required when modifying gradient stops
- Need to preserve all other gradient properties (type, transform, etc.)
- Consider position bindings too (stops can have variable-bound positions)
- Gradient stops can reference the same variable multiple times (stop 0 and stop 2 both use `red-500`)

## Related Issues

- Issue #010: Array Property Binding Replacement (similar API challenges)
- Spec 008: Error Handling (need to catch gradient reconstruction failures)
