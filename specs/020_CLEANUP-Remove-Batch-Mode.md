# 020: CLEANUP - Remove Batch Mode

## Status: TODO

## Priority: P2 (Medium)

## Description

Remove the batch mode feature (Spec 007) to simplify the codebase and reduce complexity. Batch mode adds significant complexity (conflict validation, sequential execution, partial failure handling) for a use case that may not be common enough to justify the maintenance burden.

## Current Behavior

**Batch mode allows:**
- Creating multiple keep→merge groups
- Validating conflicts between groups
- Executing all groups sequentially
- Showing per-group progress
- Handling partial failures

**Code locations:**
- Spec 007: Batch Mode
- src/code.ts: `execute-batch` message handler
- src/ui.ts: Batch table UI
- Batch-specific validation logic

## Problem

**Complexity:**
- Conflict detection between groups (keep in one group = merge in another)
- Sequential execution with no rollback
- Partial failure handling (group 3 fails, groups 1-2 already executed)
- Extra UI components (batch table, add/remove group buttons)
- Extra testing surface area

**Use case question:**
- How often do users need to merge 5+ variables at once?
- If they do, can they just run single merges multiple times?
- Is the batch UX actually faster than running merges individually?

**Maintenance burden:**
- Every new feature needs batch mode support
- Every bug needs to be tested in batch mode
- Specs need to consider batch implications

## Expected Behavior (After Removal)

**Single merge workflow only:**
1. User selects keep variable
2. User selects 1+ merge variables
3. User clicks "Preview"
4. User clicks "Merge"
5. Operation executes
6. User can repeat for additional merges

**Removed:**
- Batch table
- "Add to Batch" button
- Conflict validation between groups
- `execute-batch` message type
- Batch progress indicators

## Technical Implementation

### Step 1: Remove batch UI

**Delete from src/ui.ts:**
```typescript
// Remove batch table rendering
function renderBatchTable() { ... }

// Remove "Add to Batch" button and handler
document.getElementById('add-to-batch-btn')?.remove();

// Remove batch conflict validation
function validateBatch() { ... }

// Remove batch execution handler
case "batch-result": { ... }
case "batch-progress": { ... }
```

### Step 2: Remove batch message handlers

**Delete from src/code.ts:**
```typescript
case "execute-batch": {
  // Remove entire case block
}

// Remove batch-related message types
type BatchResultMsg = { ... }
type BatchProgressMsg = { ... }
```

### Step 3: Remove batch spec

**Archive (don't delete) Spec 007:**
```bash
mv specs/007_Batch-Mode.md specs/archive/007_Batch-Mode.md
```

Keep it archived in case we want to resurrect the feature later.

### Step 4: Update remaining specs

**Update Spec 006: Single Merge Workflow**
- Remove references to "vs batch mode"
- Update to be the primary (only) workflow

**Update Spec 008: Error Handling**
- Remove batch-specific error cases
- Remove batch conflict validation
- Keep single-merge error handling

### Step 5: Simplify UI

**After removal, the UI becomes simpler:**
```
┌─────────────────────────────────────┐
│ Variable Change-o-Matic             │
├─────────────────────────────────────┤
│ Keep Variable:                      │
│ [Select variable ▼]                 │
│                                     │
│ Merge Variables:                    │
│ ☑ red-500 (47 references)          │
│ ☑ red-600 (23 references)          │
│                                     │
│ [Preview] [Merge]                   │
└─────────────────────────────────────┘
```

No batch table, no "Add to Batch", just the core workflow.

### Step 6: Update documentation

**Update README.md:**
- Remove batch mode screenshots
- Remove batch mode instructions
- Simplify workflow explanation

**Update CHANGELOG.md:**
- Add entry: "Removed batch mode to simplify the plugin"

## Acceptance Criteria

- [ ] Batch table UI is removed
- [ ] "Add to Batch" button is removed
- [ ] `execute-batch` message handler is removed
- [ ] Batch conflict validation is removed
- [ ] Spec 007 is archived (not deleted)
- [ ] Single merge workflow still works correctly
- [ ] README is updated to remove batch mode references
- [ ] Plugin compiles with no errors
- [ ] Plugin size is reduced (fewer lines of code)

## Testing Approach

1. **Verify removal:**
   - Search codebase for "batch" (case-insensitive)
   - Verify no batch-related code remains (except archives)

2. **Test single merge:**
   - Run full single merge workflow
   - Verify no regressions
   - Verify UI looks clean without batch elements

3. **Check bundle size:**
   - Compare plugin size before/after
   - Should be smaller without batch code

## Dependencies

- This blocks no other issues (removal only)
- Other issues no longer need to consider batch mode

## Technical Considerations

- **Data migration:** No user data to migrate (batch was session-only)
- **Breaking changes:** This is a breaking change if users relied on batch mode
  - Mitigation: Announce removal, offer workaround (run merges individually)
- **Rollback plan:** Keep Spec 007 archived so we can restore if needed

## User Experience Impact

**Current:** Complex UI with batch mode that few users might use
**Proposed:** Simpler, more focused UI for the common case

**Trade-off:** Users who want to merge many variables need to do it manually (click merge multiple times).

**Mitigation:**
- Single merges are fast enough that doing 5 merges takes <30 seconds
- Users can use Preview to validate before each merge
- Less cognitive load (no batch conflicts to worry about)

## Lines of Code Removed (Estimate)

- src/ui.ts: ~200 lines (batch table, validation)
- src/code.ts: ~50 lines (batch execution)
- specs/007_Batch-Mode.md: ~100 lines (archived, not deleted)
- **Total: ~250 lines removed**

This simplifies maintenance and reduces bugs.

## Related Issues

All issues can now ignore batch mode:
- Issue #009: Gradient Stop Replacement (only single merge)
- Issue #010: Array Property Binding (only single merge)
- Issue #011: Stop Silent Error Swallowing (only single merge)
- Issue #012: Stale Variable References (only single merge)
- ... etc

## Future Considerations

**If we want to restore batch mode later:**
1. Un-archive Spec 007
2. Restore batch code from git history
3. Re-implement with lessons learned

**Alternative to batch mode:**
- Add a "Merge All" feature that merges all selected variables into the keep variable automatically
- This is simpler than batch mode (no conflict validation needed)
- Example: "Merge all variables in the 'Legacy Colors' collection into 'primary-red'"

## Announcement to Users

When releasing this change, announce:

> **Batch mode has been removed** to simplify the plugin and improve maintainability. You can still merge multiple variables by running the merge operation multiple times. Each merge takes only a few seconds, so this shouldn't significantly impact your workflow. If you relied heavily on batch mode, please let us know and we'll consider restoring it in a future version.
