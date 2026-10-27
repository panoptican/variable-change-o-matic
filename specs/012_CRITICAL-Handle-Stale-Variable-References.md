# 012: CRITICAL - Handle Stale Variable References

## Status: IMPLEMENTED — stale-variable regression tests passed

> Current reconciliation (2026-10-16): The engine validates all inputs before mutation and again before deletion; missing variables, lookup errors, keep/source overlap, remote sources, type mismatch, and alias cycles stop safely. UI execution errors stay inside the error handler and offer refresh. Variable resolved types are immutable in the public API; type mismatch is tested as an invalid selection, not a supported external type edit.
> The remaining description and pseudocode below are the original backlog record, not current implementation evidence.

## Priority: P1 (High)

## Description

Spec 008 explicitly states: "Variables may be deleted or renamed externally while the plugin is open — handle stale references gracefully." Currently, there is no detection or handling for variables that are modified/deleted between scan and execution.

## Current Behavior

1. User opens plugin
2. Plugin loads variables (including `blue-500` and `blue-600`)
3. User selects keep variable `primary-blue`, merge variable `blue-500`
4. User clicks "Preview" (scan runs, finds 10 references)
5. **Meanwhile, another user deletes `blue-500` in the Figma file**
6. User clicks "Merge"
7. Plugin tries to execute merge with stale variable ID
8. One of two outcomes:
   - Figma API returns "variable not found" → uncaught error → plugin crashes
   - OR replacement silently fails (caught by empty catch blocks) → user sees "Replaced 0 references"

## Problem

No validation that:
- The keep variable still exists
- The merge variables still exist
- The variables haven't changed types (COLOR → FLOAT)
- The variables haven't been renamed (impacts UX but not functionality)

## Expected Behavior

### Before Execution Validation

Before starting a merge operation:
1. Re-fetch the keep variable by ID
2. Re-fetch all merge variables by ID
3. If any variable is missing:
   - Show error: "Variable 'blue-500' no longer exists. Please refresh."
   - Block execution
   - Offer "Refresh" button to reload variable list

4. If any variable changed type:
   - Show error: "Variable 'blue-500' changed from COLOR to FLOAT. Please re-select."
   - Block execution

### During Execution Errors

If a variable becomes unavailable during execution:
1. Catch the error
2. Add to warnings array
3. Continue with other replacements
4. Show in completion summary: "Could not replace 3 references (variable was deleted)"

## Technical Implementation

### Step 1: Add validation before execution

**In src/code.ts, before calling `executeMerge`:**
```typescript
async function validateVariablesExist(keepId: string, mergeIds: string[]): Promise<{ valid: boolean; error?: string }> {
  const allIds = [keepId, ...mergeIds];
  const variables = figma.variables.getLocalVariables();
  const varMap = new Map(variables.map(v => [v.id, v]));

  for (const id of allIds) {
    if (!varMap.has(id)) {
      const varName = id === keepId ? 'keep variable' : 'merge variable';
      return {
        valid: false,
        error: `The ${varName} (${id}) no longer exists. The file may have been modified. Please refresh the variable list.`
      };
    }
  }

  // Check type consistency
  const keepVar = varMap.get(keepId)!;
  const keepType = keepVar.resolvedType;

  for (const id of mergeIds) {
    const mergeVar = varMap.get(id)!;
    if (mergeVar.resolvedType !== keepType) {
      return {
        valid: false,
        error: `Variable type mismatch: "${keepVar.name}" is ${keepType}, but "${mergeVar.name}" is ${mergeVar.resolvedType}. Please re-select compatible variables.`
      };
    }
  }

  return { valid: true };
}

// In message handler
case "execute-single": {
  const validation = await validateVariablesExist(msg.keepId, msg.mergeIds);
  if (!validation.valid) {
    postToUI({ type: "execution-error", error: validation.error });
    return;
  }

  const result = await executeMerge(msg.keepId, msg.mergeIds);
  postToUI({ type: "execution-result", result });
  break;
}
```

### Step 2: Handle stale references during execution

**In src/replace.ts, wrap variable lookups:**
```typescript
function safeGetVariable(id: string): Variable | null {
  try {
    return figma.variables.getVariableById(id) || null;
  } catch (e) {
    console.warn(`Variable ${id} no longer exists:`, e);
    return null;
  }
}

export async function executeMerge(keepId: string, mergeIds: string[]): Promise<ReplaceResult> {
  const keepVar = safeGetVariable(keepId);
  if (!keepVar) {
    return {
      replacedCount: 0,
      replacedPerVariable: {},
      deletedCount: 0,
      warnings: [{
        type: 'execution_failed',
        message: `Keep variable (${keepId}) no longer exists.`
      }]
    };
  }

  // Continue with execution...
}
```

### Step 3: Add UI for stale errors

**Update src/ui.ts:**
```typescript
function showExecutionError(error: string) {
  const errorDiv = document.createElement('div');
  errorDiv.className = 'error-banner';
  errorDiv.innerHTML = `
    <strong>❌ Cannot execute merge:</strong>
    <p>${error}</p>
    <button id="refresh-btn">Refresh Variables</button>
  `;

  document.querySelector('#result-area')?.appendChild(errorDiv);

  document.getElementById('refresh-btn')?.addEventListener('click', () => {
    parent.postMessage({ pluginMessage: { type: 'refresh-variables' } }, '*');
  });
}
```

### Step 4: Add refresh capability

**In src/code.ts:**
```typescript
case "refresh-variables": {
  sendVariables();
  postToUI({ type: "variables-refreshed" });
  break;
}
```

## Acceptance Criteria

- [ ] If a keep variable is deleted externally, execution is blocked with clear error message
- [ ] If a merge variable is deleted externally, execution is blocked with clear error message
- [ ] If a variable changes type externally, execution is blocked with type mismatch error
- [ ] The error message includes a "Refresh" button that reloads the variable list
- [ ] After refresh, the UI updates with the current variable state
- [ ] If a variable is deleted during execution (race condition), the error is caught and shown as a warning
- [ ] No uncaught errors crash the plugin due to stale references

## Testing Approach

1. **Simulate external deletion before execution:**
   - Open plugin, select variables
   - In Figma, delete the keep variable
   - In plugin, click "Merge"
   - Verify error message appears, execution is blocked

2. **Simulate external type change:**
   - Open plugin, select variables
   - In Figma, change keep variable from COLOR to FLOAT
   - In plugin, click "Merge"
   - Verify type mismatch error appears

3. **Simulate external deletion during execution:**
   - Open plugin, select variables
   - Mock the execution to pause mid-operation
   - Delete a merge variable externally
   - Resume execution
   - Verify the error is caught and shown as a warning

4. **Test refresh functionality:**
   - Trigger a stale variable error
   - Click "Refresh" button
   - Verify variable list updates
   - Verify deleted variables are no longer shown

## Dependencies

- Spec 008: Error Handling & Completion Feedback
- Issue #011: Stop Silent Error Swallowing (warnings integration)

## Technical Considerations

- Validation adds a small performance cost (re-fetching variables before execution)
- Race conditions are possible: validation passes, but variable deleted during execution
- Need to decide: fail fast (block execution) vs fail gracefully (continue with warnings)
- Variable renaming doesn't affect functionality (IDs are stable) but could confuse users

## User Experience Impact

**Current:** Plugin crashes or silently fails when variables are stale
**Proposed:** Clear error message with actionable recovery path (refresh)

This prevents user confusion and makes the plugin robust to collaborative editing.

## Edge Cases

1. **Variable renamed but ID unchanged:** Should work fine (IDs are what matter)
2. **Variable moved to different collection:** Should work fine (IDs are stable)
3. **Variable's value changed:** Doesn't affect replacement (bindings are by ID)
4. **Keep variable deleted but merge variables exist:** Block execution (can't replace with non-existent variable)
5. **Merge variable deleted but keep variable exists:** Block execution OR skip that merge variable (design decision)

## Related Issues

- Issue #011: Silent Error Swallowing
- Issue #013: Type Safety Issues (related to type validation)
