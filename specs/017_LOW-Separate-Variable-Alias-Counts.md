# 017: LOW - Separate Variable Alias Counts from Node Binding Counts

## Status: TODO

## Priority: P3 (Low)

## Description

The scan engine correctly counts both node-level bindings and variable-to-variable aliases (when variable A's mode value points to variable B). However, these are added to the same counts map, which mixes two conceptually different things and could confuse users.

## Current Behavior

**In src/scan.ts:**
```typescript
// Counts node-level bindings
walkAllNodes(figma.currentPage, (node) => {
  // ... count bindings on fills, strokes, effects, etc.
});

// Counts variable-to-variable aliases
countVariableAliasRefs(counts, mergeIds);
```

**Both add to the same `counts` map:**
```typescript
counts.set(variableId, (counts.get(variableId) || 0) + 1);
```

**Result:** The preview shows "12 references" which might be:
- 10 node bindings (fills, strokes, etc.)
- 2 variable aliases (other variables referencing this variable)

The user has no way to distinguish these.

## Problem

**User confusion:**
- Variable shows "0 references" in preview
- User thinks "great, this variable isn't used anywhere"
- Attempts to merge
- Deletion fails: "Cannot delete variable (referenced by another variable)"
- User is confused: "But it said 0 references!"

**Example scenario:**
- Variable `red-500` is not bound to any nodes (0 node bindings)
- Variable `error-color` has mode value = alias to `red-500` (1 variable alias)
- Preview shows "0 references" for `red-500` (only counts node bindings? or does it count the alias?)
- Actually, it DOES count the alias (adds to the same counts map)
- So preview might show "1 reference" but user doesn't know it's a variable alias, not a node binding

**Better UX:**
- Show "0 node bindings, 1 variable alias"
- OR show "1 reference (variable alias)" with a tooltip

## Expected Behavior

The UI should distinguish:
1. **Node bindings:** This variable is bound to fills, strokes, effects, text properties, etc.
2. **Variable aliases:** Other variables reference this variable as their mode value

**Preview display options:**

**Option A: Separate counts**
```
Keep Variable: primary-red (COLOR)
Merge Variables:
  ☑ red-500 (COLOR)
      → 47 node bindings, 2 variable aliases
  ☑ red-600 (COLOR)
      → 23 node bindings, 0 variable aliases
```

**Option B: Combined with tooltip**
```
Keep Variable: primary-red (COLOR)
Merge Variables:
  ☑ red-500 (COLOR)
      → 49 references (47 nodes, 2 variables) ℹ️
  ☑ red-600 (COLOR)
      → 23 references (all nodes)
```

**Option C: Simple total with warning**
```
Keep Variable: primary-red (COLOR)
Merge Variables:
  ☑ red-500 (COLOR)
      → 49 references
      ⚠️ Referenced by other variables: error-color, warning-color
  ☑ red-600 (COLOR)
      → 23 references
```

## Technical Implementation

### Step 1: Return separate counts from scan

**Update src/scan.ts:**
```typescript
export interface ScanResult {
  nodeBindings: Map<string, number>;  // Bindings on node properties
  variableAliases: Map<string, string[]>;  // variableId → [aliasedByVariableId, ...]
}

export function scanReferences(mergeIds: Set<string>): ScanResult {
  const nodeBindings = new Map<string, number>();
  const variableAliases = new Map<string, string[]>();

  // Scan node bindings
  walkAllNodes(figma.currentPage, (node) => {
    // Count bindings and add to nodeBindings map
  });

  // Scan variable aliases
  const allVariables = figma.variables.getLocalVariables();
  for (const variable of allVariables) {
    for (const modeId in variable.valuesByMode) {
      const value = variable.valuesByMode[modeId];
      if (typeof value === 'object' && value !== null && 'id' in value) {
        const aliasedId = (value as VariableAlias).id;
        if (mergeIds.has(aliasedId)) {
          if (!variableAliases.has(aliasedId)) {
            variableAliases.set(aliasedId, []);
          }
          variableAliases.get(aliasedId)!.push(variable.id);
        }
      }
    }
  }

  return { nodeBindings, variableAliases };
}
```

### Step 2: Update message types

**Update src/code.ts and src/ui.ts:**
```typescript
type ScanResultMsg = {
  type: 'scan-result';
  nodeBindings: Record<string, number>;  // Convert Map to object for postMessage
  variableAliases: Record<string, string[]>;
};
```

### Step 3: Update UI to display separate counts

**Update src/ui.ts:**
```typescript
function displayScanResults(result: ScanResultMsg) {
  const nodeBindings = new Map(Object.entries(result.nodeBindings));
  const variableAliases = new Map(Object.entries(result.variableAliases));

  for (const [varId, count] of nodeBindings) {
    const aliases = variableAliases.get(varId) || [];
    const totalRefs = count + aliases.length;

    const display = aliases.length > 0
      ? `${totalRefs} references (${count} nodes, ${aliases.length} variables)`
      : `${count} references`;

    // Show in UI...
  }
}
```

### Step 4: Add tooltips for variable aliases

**If variable has aliases, show tooltip with details:**
```typescript
if (aliases.length > 0) {
  const aliasNames = aliases.map(id => {
    const variable = figma.variables.getVariableById(id);
    return variable ? variable.name : id;
  });

  tooltip.textContent = `Referenced by variables: ${aliasNames.join(', ')}`;
}
```

## Acceptance Criteria

- [ ] Preview shows separate counts for node bindings and variable aliases
- [ ] A variable with 0 node bindings but 1 variable alias shows "1 reference (variable alias)"
- [ ] A variable with 10 node bindings and 0 variable aliases shows "10 references"
- [ ] A variable with 10 node bindings and 2 variable aliases shows "12 references (10 nodes, 2 variables)"
- [ ] Hovering over the alias count shows which variables reference it
- [ ] The counts are accurate (no double-counting)

## Testing Approach

1. **Create test scenario:**
   - Variable `red-500` bound to 5 rectangles (5 node bindings)
   - Variable `error-color` with mode value = alias to `red-500` (1 variable alias)
   - Variable `warning-color` with mode value = alias to `red-500` (1 variable alias)

2. **Run preview:**
   - Select `red-500` as merge variable
   - Verify preview shows "7 references (5 nodes, 2 variables)"
   - Hover over the count
   - Verify tooltip shows "Referenced by variables: error-color, warning-color"

3. **Test edge cases:**
   - Variable with only node bindings (no aliases)
   - Variable with only aliases (no node bindings)
   - Variable with no references at all

## Dependencies

- None (this is a UI enhancement)

## Technical Considerations

- **Alias replacement:** When we replace variable A with variable B, what happens to variables that alias A?
  - Option 1: Update them to alias B instead
  - Option 2: Leave them as-is (might break if A is deleted)
  - **Current behavior:** Unknown — need to investigate

- **Circular aliases:** Can variable A alias B, and B alias A? (Probably not allowed by Figma, but worth checking)

- **Performance:** Scanning variable aliases is a separate operation from scanning nodes. If there are 1,000 variables, this could be slow.

## User Experience Impact

**Current:** Confusing when variables with only aliases show "0 references" (or do they show 1?)
**Proposed:** Clear distinction between node bindings and variable aliases

This helps users understand the full impact of merging a variable.

## Related Issues

- Issue #012: Stale Variable References (variable aliases might become stale too)
- Spec 004: Scan & Preview Engine (main scan logic)

## Open Questions

1. **What happens to variable aliases during replacement?**
   - If variable A aliases variable B, and we merge B into C, does A now alias C?
   - Need to test and document this behavior

2. **Should we count aliases at all?**
   - Aliases don't need to be "replaced" in the same way node bindings do
   - They might automatically update when the aliased variable is replaced
   - Maybe aliases shouldn't be part of the count?

3. **Should we show variable names or IDs in tooltips?**
   - Names are friendlier but might not be unique
   - IDs are unique but not user-friendly
   - Compromise: show names with IDs in parentheses?
   - **Answered 2026-11-19 (Jason):** names with IDs in parentheses, for example "Primary/500 (VariableID:12:34)". This replaces the names-only tooltip text in Step 4 and in the Testing Approach.

## Future Enhancements

- Show a list of all variable aliases in a separate section
- Allow users to "preview" variable aliases (see which variables would be affected)
- Add a "Replace aliases" checkbox (if we want to give users control)
