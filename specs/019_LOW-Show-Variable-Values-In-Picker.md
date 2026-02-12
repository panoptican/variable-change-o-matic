# 019: LOW - Show Variable Values in Picker for Visual Confirmation

## Status: TODO

## Priority: P3 (Low)

## Description

Currently, the variable picker shows variable name, type, and collection, but not the actual value. For color variables especially, showing the color visually would help users confirm they're merging the correct variables.

## Current Behavior

**Variable picker displays:**
- Variable name: "red-500"
- Variable type: "COLOR"
- Variable collection: "Design System / Colors"

**Missing:**
- The actual color value (e.g., #EF4444)
- Visual color swatch
- Other variable type values (numbers, strings, booleans)

## Problem

**User confusion:**
- User has 10 red variables: `red-100`, `red-200`, ..., `red-900`
- They all look similar by name alone
- User wants to merge `red-500` into `primary-red`
- But which one is `red-500`? Is it #EF4444 or #DC2626?
- User has to open Figma's variable panel, find the variable, check the value, come back to the plugin

**Especially problematic for:**
- Color variables (many similar colors)
- Number variables (is `spacing-medium` 16 or 24?)
- String variables (what's the actual text value?)

## Expected Behavior

**For COLOR variables:**
- Show a color swatch next to the variable name
- Show the hex value (e.g., #EF4444)
- Example: `🟥 red-500 (#EF4444) - COLOR`

**For FLOAT variables:**
- Show the numeric value
- Example: `spacing-medium (16) - FLOAT`

**For STRING variables:**
- Show the string value (truncated if long)
- Example: `font-family ("Inter") - STRING`

**For BOOLEAN variables:**
- Show true/false
- Example: `feature-enabled (true) - BOOLEAN`

## Technical Implementation

### Step 1: Extract variable values

**Update src/load-variables.ts:**
```typescript
export interface VariableInfo {
  id: string;
  name: string;
  type: VariableResolvedType;
  collectionName: string;
  resolvedValue: string;  // NEW: formatted value
  colorHex?: string;       // NEW: hex color for COLOR variables
}

function getResolvedValue(variable: Variable): { value: string; colorHex?: string } {
  // Get the value for the first mode (or default mode)
  const modeId = Object.keys(variable.valuesByMode)[0];
  const value = variable.valuesByMode[modeId];

  // Handle different variable types
  if (variable.resolvedType === 'COLOR' && typeof value === 'object' && 'r' in value) {
    const rgb = value as RGB;
    const hex = rgbToHex(rgb);
    return { value: hex, colorHex: hex };
  } else if (variable.resolvedType === 'FLOAT') {
    return { value: String(value) };
  } else if (variable.resolvedType === 'STRING') {
    return { value: `"${value}"` };
  } else if (variable.resolvedType === 'BOOLEAN') {
    return { value: value ? 'true' : 'false' };
  } else if (typeof value === 'object' && 'id' in value) {
    // Variable alias
    const aliasedVar = figma.variables.getVariableById((value as VariableAlias).id);
    return { value: `→ ${aliasedVar?.name || 'unknown'}` };
  }

  return { value: String(value) };
}

function rgbToHex(rgb: RGB): string {
  const r = Math.round(rgb.r * 255);
  const g = Math.round(rgb.g * 255);
  const b = Math.round(rgb.b * 255);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
}

export function loadVariables(): VariableInfo[] {
  const collections = figma.variables.getLocalVariableCollections();
  const allVariables: VariableInfo[] = [];

  for (const collection of collections) {
    for (const variableId of collection.variableIds) {
      const variable = figma.variables.getVariableById(variableId);
      if (!variable) continue;

      const { value, colorHex } = getResolvedValue(variable);

      allVariables.push({
        id: variable.id,
        name: variable.name,
        type: variable.resolvedType,
        collectionName: collection.name,
        resolvedValue: value,
        colorHex
      });
    }
  }

  return allVariables;
}
```

### Step 2: Update UI to show values

**Update src/ui/picker.ts:**
```typescript
function renderVariableOption(variable: VariableInfo): HTMLElement {
  const option = document.createElement('div');
  option.className = 'variable-option';

  // Color swatch (if COLOR variable)
  if (variable.colorHex) {
    const swatch = document.createElement('span');
    swatch.className = 'color-swatch';
    swatch.style.backgroundColor = variable.colorHex;
    swatch.style.border = '1px solid rgba(0, 0, 0, 0.1)';
    option.appendChild(swatch);
  }

  // Variable name
  const name = document.createElement('span');
  name.className = 'variable-name';
  name.textContent = variable.name;
  option.appendChild(name);

  // Variable value
  const value = document.createElement('span');
  value.className = 'variable-value';
  value.textContent = variable.resolvedValue;
  option.appendChild(value);

  // Variable type
  const type = document.createElement('span');
  type.className = 'variable-type';
  type.textContent = variable.type;
  option.appendChild(type);

  return option;
}
```

### Step 3: Style the value display

**Add CSS:**
```css
.variable-option {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px;
  border-radius: 4px;
}

.variable-option:hover {
  background: #f5f5f5;
}

.color-swatch {
  width: 20px;
  height: 20px;
  border-radius: 4px;
  flex-shrink: 0;
}

.variable-name {
  flex: 1;
  font-weight: 500;
}

.variable-value {
  color: #666;
  font-size: 12px;
  font-family: 'SF Mono', 'Monaco', monospace;
}

.variable-type {
  color: #999;
  font-size: 11px;
  text-transform: uppercase;
}
```

### Step 4: Handle variable aliases

If a variable's value is an alias to another variable, show the aliased variable name:

```typescript
// In getResolvedValue:
if (typeof value === 'object' && 'id' in value) {
  const aliasedVar = figma.variables.getVariableById((value as VariableAlias).id);
  return {
    value: `→ ${aliasedVar?.name || 'unknown'}`,
    colorHex: aliasedVar && aliasedVar.resolvedType === 'COLOR'
      ? getColorHex(aliasedVar)
      : undefined
  };
}
```

### Step 5: Handle multiple modes

If a variable has multiple modes with different values, show the first mode's value with an indicator:

```typescript
function getResolvedValue(variable: Variable): { value: string; colorHex?: string } {
  const modes = Object.keys(variable.valuesByMode);
  const firstModeId = modes[0];
  const value = variable.valuesByMode[firstModeId];

  // ... format value ...

  // If multiple modes, add indicator
  const suffix = modes.length > 1 ? ` (+${modes.length - 1} modes)` : '';

  return { value: formattedValue + suffix, colorHex };
}
```

## Acceptance Criteria

- [ ] COLOR variables show a color swatch (20x20px) and hex value
- [ ] FLOAT variables show their numeric value
- [ ] STRING variables show their string value (in quotes)
- [ ] BOOLEAN variables show "true" or "false"
- [ ] Variable aliases show "→ aliased-variable-name"
- [ ] Values are displayed in a monospace font for readability
- [ ] If a variable has multiple modes, the first mode's value is shown with a "+N modes" indicator
- [ ] The UI remains performant with 100+ variables

## Testing Approach

1. **Test COLOR variables:**
   - Create `red-500 = #EF4444`
   - Open picker
   - Verify swatch shows red color
   - Verify hex value "#EF4444" is displayed

2. **Test FLOAT variables:**
   - Create `spacing-medium = 16`
   - Open picker
   - Verify value "16" is displayed

3. **Test STRING variables:**
   - Create `font-family = "Inter"`
   - Open picker
   - Verify value `"Inter"` is displayed (with quotes)

4. **Test BOOLEAN variables:**
   - Create `feature-enabled = true`
   - Open picker
   - Verify value "true" is displayed

5. **Test variable aliases:**
   - Create `primary-red → red-500`
   - Open picker
   - Verify value "→ red-500" is displayed
   - Verify color swatch shows red (inherited from alias)

6. **Test multiple modes:**
   - Create variable with 3 modes (light, dark, high-contrast)
   - Open picker
   - Verify first mode's value is shown with "+2 modes" indicator

## Dependencies

- None (this is a standalone enhancement)

## Technical Considerations

- **RGB to Hex conversion:** Need accurate conversion preserving color values
- **Mode selection:** Which mode to show? First mode? Default mode? Active mode in file?
  - **Recommendation:** Show first mode by default (simplest)
- **Alpha channel:** COLOR variables can have alpha. Should we show RGBA or just RGB?
  - **Recommendation:** Show RGB in hex, optionally show alpha as separate value
- **Very long strings:** STRING variables might be very long. Truncate at ~30 characters?
- **Performance:** Getting variable values for 100+ variables might be slow. Consider caching.

## User Experience Impact

**Current:** Users have to context-switch to Figma's variable panel to check values
**Proposed:** Values are visible directly in the picker, reducing friction

This makes the picker self-contained and faster to use.

## Related Issues

- Spec 003: Variable Picker UI (main picker implementation)
- Issue #017: Separate Variable Alias Counts (related to showing alias information)

## Future Enhancements

### Color Contrast Checking
For COLOR variables, show contrast ratio between keep and merge variables:
```
Keep: primary-red (#EF4444)
Merge: red-500 (#DC2626) ⚠️ Low contrast (1.2:1)
```

### Value Comparison
Show diff between keep and merge variable values:
```
Keep: spacing-medium (16)
Merge: spacing-lg (24) +8px
```

### Multi-mode Display
Expand to show all modes' values:
```
primary-red:
  Light: #EF4444
  Dark: #FCA5A5
  High Contrast: #DC2626
```

### Interactive Swatches
Click a color swatch to open Figma's color picker (if possible via plugin API).
