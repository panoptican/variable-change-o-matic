# 014: MEDIUM - Add Progress Indicators for Long Operations

## Status: TODO

## Priority: P2 (Medium)

## Description

Spec 004 suggests: "Consider a progress indicator (e.g., 'Executing group 2 of 5…')." Currently, scan and replace operations provide no feedback during execution, which is problematic for large files (10,000+ layers).

## Current Behavior

1. User clicks "Preview" (scan)
2. UI freezes for N seconds (no feedback)
3. Results appear suddenly

OR

1. User clicks "Merge" (replace)
2. UI freezes for N seconds (no feedback)
3. Completion message appears suddenly

For large files, "N seconds" could be 5-10+ seconds of frozen UI with no indication the plugin is working.

## Problem

Users don't know:
- Is the plugin working or crashed?
- How long will this take?
- Can I cancel if I made a mistake?

This creates anxiety and leads users to:
- Close the plugin prematurely
- Click the button multiple times
- Think the plugin is broken

## Expected Behavior

### For Scan Operations (Preview)

1. User clicks "Preview"
2. UI shows: "Scanning file for variable references…"
3. Progress updates periodically: "Scanned 1,234 of ~5,000 nodes…"
4. Results appear when complete

### For Replace Operations (Merge)

1. User clicks "Merge"
2. UI shows: "Replacing variables…"
3. Progress updates periodically: "Replaced 45 references, deleted 2 variables…"
4. Completion summary appears

### For Cancellable Operations

Optionally add a "Cancel" button:
- User clicks "Cancel"
- Operation stops after current node
- Partial results are shown (if applicable)

## Technical Implementation

### Step 1: Add progress state to UI

**Update src/ui.ts:**
```typescript
let progressContainer: HTMLElement | null = null;

function showProgress(message: string) {
  if (!progressContainer) {
    progressContainer = document.createElement('div');
    progressContainer.className = 'progress-container';
    document.querySelector('#result-area')?.appendChild(progressContainer);
  }

  progressContainer.innerHTML = `
    <div class="progress-spinner"></div>
    <p>${message}</p>
  `;
}

function hideProgress() {
  progressContainer?.remove();
  progressContainer = null;
}

function updateProgress(message: string) {
  if (progressContainer) {
    progressContainer.querySelector('p')!.textContent = message;
  }
}
```

### Step 2: Add progress reporting to scan engine

**Update src/scan.ts:**
```typescript
export function scanReferences(
  mergeIds: Set<string>,
  onProgress?: (scanned: number, total: number) => void
): Map<string, number> {
  const counts = new Map<string, number>();
  const root = figma.currentPage;

  let scanned = 0;
  const total = countNodes(root); // Helper to count total nodes

  walkAllNodes(root, (node) => {
    scanned++;

    // Report progress every 100 nodes
    if (scanned % 100 === 0 && onProgress) {
      onProgress(scanned, total);
    }

    // Existing scan logic...
  });

  return counts;
}
```

### Step 3: Add progress reporting to replace engine

**Update src/replace.ts:**
```typescript
export async function executeMerge(
  keepId: string,
  mergeIds: string[],
  onProgress?: (message: string) => void
): Promise<ReplaceResult> {
  const mergeIdSet = new Set(mergeIds);

  onProgress?.('Starting replacement...');

  // Scan phase
  onProgress?.('Scanning for references...');
  const counts = scanReferences(mergeIdSet, (scanned, total) => {
    onProgress?.(`Scanned ${scanned} of ${total} nodes...`);
  });

  // Replace phase
  onProgress?.('Replacing variable bindings...');
  let replaced = 0;
  walkAllNodes(figma.currentPage, (node) => {
    // Replace logic...
    if (replaced % 10 === 0) {
      onProgress?.(`Replaced ${replaced} references...`);
    }
  });

  // Deletion phase
  onProgress?.('Deleting merged variables...');
  const deleted = await deleteVariables(mergeIds, onProgress);

  onProgress?.('Complete!');

  return { ... };
}
```

### Step 4: Wire up progress to UI

**Update src/code.ts:**
```typescript
case "execute-single": {
  const result = await executeMerge(
    msg.keepId,
    msg.mergeIds,
    (message) => {
      postToUI({ type: "progress-update", message });
    }
  );
  postToUI({ type: "execution-result", result });
  break;
}
```

**Update src/ui.ts message handler:**
```typescript
case "progress-update": {
  updateProgress(msg.message);
  break;
}
```

### Step 5: Add cancellation support (optional)

**Add cancel state:**
```typescript
let cancelled = false;

window.addEventListener('message', (event) => {
  const msg = event.data.pluginMessage;
  if (msg.type === 'cancel-operation') {
    cancelled = true;
  }
});
```

**Check cancel flag in loops:**
```typescript
walkAllNodes(root, (node) => {
  if (cancelled) {
    throw new Error('Operation cancelled by user');
  }
  // ... rest of logic
});
```

## Acceptance Criteria

- [ ] Scan operations show "Scanning file for variable references…" immediately
- [ ] Progress updates at least every 1 second during long operations
- [ ] Progress shows number of nodes scanned (e.g., "Scanned 1,234 nodes…")
- [ ] Replace operations show "Replacing variables…" immediately
- [ ] Progress shows number of references replaced (e.g., "Replaced 45 references…")
- [ ] Progress UI disappears when operation completes
- [ ] No progress flicker for fast operations (<1 second)

## Testing Approach

1. **Test with small file (100 nodes):**
   - Should complete instantly without progress flicker
   - Or show progress for <1 second

2. **Test with large file (10,000 nodes):**
   - Progress should update smoothly every ~1 second
   - Should show increasing node/reference counts
   - Should complete with final summary

3. **Test cancellation (if implemented):**
   - Start a long operation
   - Click cancel after 2 seconds
   - Verify operation stops
   - Verify partial results are shown (or clean state is restored)

## Dependencies

- None (this is an enhancement)

## Technical Considerations

- **Performance:** Don't update progress too frequently (every node) or it'll slow down the operation
- **Async updates:** Need to yield to the event loop periodically so UI can update
- **Estimation:** Total node count is approximate (some nodes might be skipped)
- **Cancellation complexity:** If supporting cancellation, need to handle partial state carefully

### Yielding to Event Loop

For very long operations, consider yielding:
```typescript
async function walkAllNodesAsync(
  node: BaseNode,
  callback: (node: SceneNode) => void
): Promise<void> {
  let count = 0;

  await walk(node);

  async function walk(n: BaseNode) {
    if ('children' in n) {
      for (const child of n.children) {
        callback(child as SceneNode);
        count++;

        // Yield every 100 nodes
        if (count % 100 === 0) {
          await new Promise(resolve => setTimeout(resolve, 0));
        }

        await walk(child);
      }
    }
  }
}
```

This allows the UI to update during long operations.

## User Experience Impact

**Current:** User anxiety during long operations
**Proposed:** Clear feedback that the operation is progressing

This simple change dramatically improves perceived performance and user confidence.

## Related Issues

- Spec 004: Scan & Preview Engine (mentions progress indicators)
- Issue #015: Performance Testing (progress helps debug slow operations)

## Future Enhancements

- Estimated time remaining
- Percentage completion bar
- Detailed breakdown: "Scanned fills: 234, strokes: 45, effects: 12..."
- Ability to pause/resume operations
