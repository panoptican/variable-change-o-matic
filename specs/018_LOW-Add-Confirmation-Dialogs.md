# 018: LOW - Add Confirmation Dialogs for Destructive Operations

## Status: TODO

## Priority: P3 (Low)

## Description

Currently, clicking "Merge" immediately executes the operation. For large merges affecting many references, an accidental click could cause significant damage with no way to undo (Figma's native undo might not work perfectly for plugin operations).

## Current Behavior

1. User selects keep variable
2. User selects merge variables
3. User clicks "Preview" (sees scan results)
4. User clicks "Merge"
5. **Operation executes immediately — no confirmation**
6. Variables are replaced and deleted
7. No way to undo except Figma's native undo (which might be unreliable)

## Problem

**Accidental clicks:**
- User meant to click "Cancel" but clicked "Merge"
- User was experimenting with selections and clicked "Merge" too quickly
- User didn't realize the scope of the operation

**No confirmation for high-impact operations:**
- Merging 100 references across 1,000 nodes
- Deleting 10 variables at once (batch mode, but we're removing it)
- Operations that can't be easily undone

**False sense of safety:**
- Users assume there will be a confirmation dialog
- When there isn't one, they're surprised and frustrated

## Expected Behavior

**For single merge operations:**
- If the operation affects >10 references, show confirmation dialog
- If the operation deletes >1 variable, show confirmation dialog
- Dialog shows:
  - Number of references to be replaced
  - Number of variables to be deleted
  - Warning that this cannot be easily undone
  - "Cancel" and "Merge" buttons

**For low-impact operations:**
- If the operation affects ≤10 references and deletes 1 variable, no confirmation (execute immediately)
- This keeps the UX fast for simple merges

## Technical Implementation

### Step 1: Add confirmation UI component

**Create src/ui/confirmation-dialog.ts:**
```typescript
export interface ConfirmationOptions {
  title: string;
  message: string;
  details?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  dangerous?: boolean;  // Show in red
}

export function showConfirmation(options: ConfirmationOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'confirmation-overlay';

    const dialog = document.createElement('div');
    dialog.className = 'confirmation-dialog';

    dialog.innerHTML = `
      <h3>${options.title}</h3>
      <p>${options.message}</p>
      ${options.details ? `
        <ul class="confirmation-details">
          ${options.details.map(d => `<li>${d}</li>`).join('')}
        </ul>
      ` : ''}
      <div class="confirmation-actions">
        <button id="confirm-cancel" class="secondary">
          ${options.cancelLabel || 'Cancel'}
        </button>
        <button id="confirm-ok" class="${options.dangerous ? 'danger' : 'primary'}">
          ${options.confirmLabel || 'OK'}
        </button>
      </div>
    `;

    overlay.appendChild(dialog);
    document.body.appendChild(overlay);

    document.getElementById('confirm-cancel')!.addEventListener('click', () => {
      overlay.remove();
      resolve(false);
    });

    document.getElementById('confirm-ok')!.addEventListener('click', () => {
      overlay.remove();
      resolve(true);
    });

    // Close on overlay click
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        overlay.remove();
        resolve(false);
      }
    });
  });
}
```

### Step 2: Add confirmation check before execution

**Update src/ui.ts:**
```typescript
async function handleMergeClick() {
  // Calculate impact
  const totalReferences = scanResult.nodeBindings.reduce((sum, count) => sum + count, 0);
  const variableCount = selectedMergeVariables.length;

  // Show confirmation for high-impact operations
  if (totalReferences > 10 || variableCount > 1) {
    const confirmed = await showConfirmation({
      title: 'Confirm Merge',
      message: 'This operation will permanently replace variables and cannot be easily undone.',
      details: [
        `Replace ${totalReferences} variable references across the file`,
        `Delete ${variableCount} variable${variableCount > 1 ? 's' : ''}`,
        'Figma\'s native undo may not fully restore the previous state'
      ],
      confirmLabel: 'Merge',
      cancelLabel: 'Cancel',
      dangerous: true
    });

    if (!confirmed) {
      return;  // User cancelled
    }
  }

  // Proceed with merge
  executeMerge();
}
```

### Step 3: Add thresholds for confirmation

**Configurable thresholds:**
```typescript
const CONFIRMATION_THRESHOLDS = {
  references: 10,      // Show confirmation if >10 references
  variables: 1,        // Show confirmation if >1 variable
  alwaysConfirm: false // If true, always confirm (user preference?)
};

function shouldConfirm(totalReferences: number, variableCount: number): boolean {
  if (CONFIRMATION_THRESHOLDS.alwaysConfirm) return true;
  if (totalReferences > CONFIRMATION_THRESHOLDS.references) return true;
  if (variableCount > CONFIRMATION_THRESHOLDS.variables) return true;
  return false;
}
```

### Step 4: Add keyboard shortcuts

**Support keyboard navigation in dialog:**
```typescript
dialog.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    // Confirm with Enter
    document.getElementById('confirm-ok')!.click();
  } else if (e.key === 'Escape') {
    // Cancel with Escape
    document.getElementById('confirm-cancel')!.click();
  }
});

// Auto-focus the dialog
setTimeout(() => {
  (dialog.querySelector('button') as HTMLElement)?.focus();
}, 0);
```

### Step 5: Style the confirmation dialog

**Add CSS for the dialog:**
```css
.confirmation-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.confirmation-dialog {
  background: white;
  padding: 24px;
  border-radius: 8px;
  max-width: 400px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
}

.confirmation-details {
  margin: 16px 0;
  padding-left: 20px;
  color: #666;
}

.confirmation-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  margin-top: 24px;
}

button.danger {
  background: #e74c3c;
  color: white;
}

button.danger:hover {
  background: #c0392b;
}
```

## Acceptance Criteria

- [ ] Operations affecting >10 references show a confirmation dialog
- [ ] Operations deleting >1 variable show a confirmation dialog
- [ ] Operations affecting ≤10 references and 1 variable execute immediately (no confirmation)
- [ ] Confirmation dialog clearly states the operation is destructive
- [ ] Confirmation dialog shows the number of references and variables affected
- [ ] User can cancel the operation from the confirmation dialog
- [ ] Dialog is accessible via keyboard (Enter to confirm, Escape to cancel)
- [ ] Clicking outside the dialog cancels the operation

## Testing Approach

1. **Test high-impact operation:**
   - Select a merge affecting 50 references
   - Click "Merge"
   - Verify confirmation dialog appears
   - Click "Cancel"
   - Verify operation is cancelled

2. **Test low-impact operation:**
   - Select a merge affecting 5 references and 1 variable
   - Click "Merge"
   - Verify NO confirmation dialog (executes immediately)

3. **Test keyboard navigation:**
   - Open confirmation dialog
   - Press Escape
   - Verify dialog closes and operation is cancelled

4. **Test overlay click:**
   - Open confirmation dialog
   - Click outside the dialog
   - Verify dialog closes and operation is cancelled

## Dependencies

- None (this is a standalone enhancement)

## Technical Considerations

- **Threshold tuning:** The "10 references" threshold is arbitrary. Might need adjustment based on user feedback.
- **User preference:** Some users might want to always confirm, others might want to disable confirmation entirely. Consider adding a preference setting.
- **Accessibility:** Dialog should be accessible (focus management, ARIA labels, keyboard navigation)
- **Mobile:** Dialog should work on small screens (though Figma plugins are desktop-only)

## User Experience Impact

**Current:** Risk of accidental clicks causing damage
**Proposed:** Safety net for high-impact operations, fast execution for low-impact

This improves user confidence and reduces anxiety around using the plugin.

## Alternative Approaches

### Option A: Always confirm
- Show confirmation for every merge operation
- **Pros:** Maximum safety
- **Cons:** Annoying for simple merges (user has to click twice every time)

### Option B: Never confirm
- Execute immediately always
- **Pros:** Fast, simple UX
- **Cons:** Risk of accidental clicks

### Option C: Threshold-based (RECOMMENDED)
- Confirm for high-impact operations only
- **Pros:** Balance between safety and speed
- **Cons:** Requires tuning the threshold

### Option D: Preference-based
- Let users choose: "Always confirm", "Never confirm", "Smart confirm"
- **Pros:** Maximum flexibility
- **Cons:** Adds complexity

**Recommendation:** Start with Option C (threshold-based), add Option D (preferences) if users request it.

## Related Issues

- Spec 008: Error Handling & Completion Feedback (related to building user trust)
- Issue #012: Stale Variable References (confirmation could include staleness check)

## Future Enhancements

- Add a "Don't ask me again" checkbox (stores preference)
- Show a preview of which nodes will be affected (visual highlight)
- Add an "Undo" button after execution (if possible)
- Estimate the time the operation will take
