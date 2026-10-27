# 011: CRITICAL - Stop Silent Error Swallowing

## Status: IMPLEMENTED — failure injection and native safe-stop verified

> Current reconciliation (2026-10-16): Writes are counted only after read-back verification. Failed or unsupported replacements, stale objects, and incomplete audits retain source variables. The completion banner reports warnings as needing attention; it does not claim a complete merge. See merge-safety-verification.md for regression evidence.
> The remaining description and pseudocode below are the original backlog record, not current implementation evidence.

## Priority: P0 (Blocker)

## Description

Throughout the replace engine, errors are caught with `catch (_) { /* skip */ }` or `catch (_) {}`, meaning failed replacements are completely silent. Users see "Replaced 20 references" when actually only 18 succeeded, with no indication of what went wrong.

This violates Spec 008's requirement: "Network/API errors from the Figma Plugin API are caught and shown as user-friendly messages."

## Current Behavior

**Multiple locations in src/replace.ts:**

```typescript
// Line 55
try {
  arr[i] = figma.variables.setBoundVariableForPaint(arr[i], field as any, keepVar);
  changed = true;
  replaced++;
  recordHit(perVariable, (alias as any).id);
} catch (_) { /* skip */ }

// Line 102
try {
  (node as FrameNode).layoutGrids = arr;
} catch (_) { /* skip */ }

// Line 147
try {
  (node as any).setBoundVariable(prop, keepVar);
  replaced++;
  recordHit(perVariable, item.id);
} catch (_) { /* skip */ }
```

## Problem

1. A replacement operation fails (e.g., API error, invalid binding, type mismatch)
2. The error is caught and silently ignored
3. The `replaced` counter is NOT incremented (good)
4. But the user has no idea anything went wrong
5. The merge variable might still have bindings, causing deletion to fail
6. User is confused: "Why can't I delete this variable? The plugin said it replaced everything!"

## Expected Behavior

When a replacement fails:
1. Log the error to console (at minimum)
2. Collect the error as a warning
3. Include warnings in the execution result
4. Show warnings in the completion UI
5. User sees: "Replaced 18 of 20 references. 2 failed: [reason]"

## Technical Implementation

### Step 1: Add warnings array to return type

**Update src/replace.ts return types:**
```typescript
interface ReplaceResult {
  replacedCount: number;
  replacedPerVariable: Record<string, number>;
  deletedCount: number;
  warnings: Array<{
    type: 'replacement_failed' | 'deletion_failed';
    message: string;
    variableId?: string;
    nodeName?: string;
    property?: string;
  }>;
}
```

### Step 2: Collect errors instead of swallowing

```typescript
const warnings: ReplaceResult['warnings'] = [];

// In replacePaintBindings
try {
  arr[i] = figma.variables.setBoundVariableForPaint(arr[i], field as any, keepVar);
  changed = true;
  replaced++;
  recordHit(perVariable, (alias as any).id);
} catch (e) {
  warnings.push({
    type: 'replacement_failed',
    message: `Failed to replace paint binding: ${e}`,
    property: prop,
    nodeName: node.name
  });
  console.warn(`Failed to replace paint binding on ${node.name}.${prop}:`, e);
}
```

### Step 3: Include warnings in result

```typescript
return {
  replacedCount: replaced,
  replacedPerVariable: perVariable,
  deletedCount: deleted,
  warnings
};
```

### Step 4: Display warnings in UI

**Update src/ui.ts completion display:**
```typescript
if (result.warnings.length > 0) {
  // Show warning banner
  const warningSection = document.createElement('div');
  warningSection.className = 'warning-section';
  warningSection.innerHTML = `
    <strong>⚠️ ${result.warnings.length} warning(s):</strong>
    <ul>
      ${result.warnings.map(w => `<li>${w.message}</li>`).join('')}
    </ul>
  `;
  resultsContainer.appendChild(warningSection);
}
```

## Error Categories to Handle

1. **Paint/Effect Binding Failures**
   - Variable type mismatch (trying to bind FLOAT to color)
   - API errors from Figma
   - Invalid paint/effect objects

2. **Property Binding Failures**
   - Property doesn't support bindings
   - Node type doesn't have the property
   - Variable type incompatible with property

3. **Deletion Failures**
   - Variable is bound to a style
   - Variable is aliased by another variable
   - Variable is used in a published component

4. **Stale Reference Errors**
   - Variable was deleted externally
   - Node was deleted during operation
   - File structure changed during operation

## Acceptance Criteria

- [ ] If a paint binding replacement fails, it's logged to console
- [ ] If a paint binding replacement fails, it's added to the warnings array
- [ ] The completion UI shows a warning section if any warnings exist
- [ ] Each warning includes enough context to debug (node name, property, reason)
- [ ] The replaced count is accurate (doesn't count failed replacements)
- [ ] No errors are silently swallowed anywhere in the codebase

## Testing Approach

1. **Simulate API failure:**
   - Mock `setBoundVariableForPaint` to throw an error
   - Execute merge
   - Verify warning appears in console and UI

2. **Type mismatch:**
   - Try to replace a COLOR variable binding with a FLOAT variable (shouldn't be possible via UI, but test the engine)
   - Verify error is caught and reported

3. **Deletion failure:**
   - Bind a variable to a style
   - Try to merge and delete it
   - Verify deletion failure is reported as a warning

## Dependencies

- Spec 008: Error Handling & Completion Feedback
- Spec 005: Bulk Replace & Auto-Delete Engine

## Technical Considerations

- Balance between verbosity and usefulness — don't overwhelm users with technical errors
- Consider different error severity levels (error vs warning)
- Some "errors" are expected (e.g., trying to set a binding that doesn't apply) and shouldn't be warnings
- Need to distinguish between "this operation wasn't applicable" vs "this operation failed unexpectedly"

## User Experience Impact

**Current:** "Replaced 20 references" (but 2 silently failed)
**Proposed:** "Replaced 18 of 20 references. 2 warnings: [details]"

This builds user trust and makes debugging possible.

## Related Issues

- Issue #009: Gradient Stop Replacement (currently fails silently)
- Issue #010: Array Property Binding Replacement (currently fails silently)
- Issue #012: Stale Variable Reference Handling (will generate warnings)
