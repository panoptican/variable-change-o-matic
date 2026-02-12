# 016: MEDIUM - Test Component Instance Variable Bindings

## Status: TODO

## Priority: P2 (Medium)

## Description

Spec 005 explicitly requires: "Replacement works inside component instances and variants." While the code sets `figma.skipInvisibleInstanceChildren = false` in traverse.ts, there's no validation that component instance overrides with variable bindings are handled correctly.

## Current Behavior

**In src/traverse.ts:7:**
```typescript
figma.skipInvisibleInstanceChildren = false;
```

This setting ensures the traversal visits all nodes inside component instances, even hidden ones. However:
- No explicit testing for instance-specific bindings
- No handling for instance swap properties
- No testing for variant property bindings
- Unknown behavior for nested instances

## Problem

Component instances are complex:
1. They inherit properties from the main component
2. They can override properties (fills, strokes, text, etc.)
3. Overrides can have variable bindings
4. Variants add another layer of complexity
5. Nested instances (instance inside instance) are even more complex

**Edge cases that might break:**
- Main component has `fill = red-500`, instance overrides to `fill = blue-500`
- Main component has no variable binding, instance adds a binding
- Instance uses a variable in a text override
- Instance swaps to a different component that has variable bindings
- Variant property is bound to a boolean/string variable

## Expected Behavior

Variable replacement should work correctly for:
1. **Instance overrides:** If an instance overrides a property with a variable binding, replace it
2. **Inherited bindings:** If the main component has a binding and the instance doesn't override, replace it (this affects all instances)
3. **Variant properties:** If a variant property references a variable, replace it
4. **Nested instances:** If an instance contains another instance with bindings, replace them
5. **Instance swap properties:** If a property that swaps components references a variable, replace it

## Technical Implementation

### Step 1: Understand instance binding behavior

Component instances can have bindings in two places:

**A. Main component binding (inherited by all instances):**
```typescript
const component = figma.createComponent();
component.fills = [{ type: 'SOLID', color: { r: 1, g: 0, b: 0 } }];
component.setBoundVariable('fills', redVariable);

const instance1 = component.createInstance();
const instance2 = component.createInstance();
// Both instances inherit the red variable binding
```

**B. Instance override binding:**
```typescript
const instance = component.createInstance();
instance.setBoundVariable('fills', blueVariable);
// This instance now has a blue binding, overriding the component's red binding
```

### Step 2: Test main component bindings

**Test case 1:** Replace a variable bound in the main component
- Create main component with `fill = red-500`
- Create 5 instances of the component
- Merge `red-500` into `primary-red`
- **Expected:** Main component's binding updates, all 5 instances inherit the new binding
- **Count:** Should show 1 reference (the main component)

**Question:** Should the scan count the main component once, or count all 5 instances?

**Answer:** Count the main component once. Instances inherit bindings, so updating the main component affects all instances automatically.

### Step 3: Test instance override bindings

**Test case 2:** Replace a variable bound in an instance override
- Create main component with `fill = red-500`
- Create instance and override `fill = blue-500`
- Merge `blue-500` into `primary-blue`
- **Expected:** Instance override updates, main component unchanged
- **Count:** Should show 1 reference (the instance override)

### Step 4: Test variant properties

**Test case 3:** Replace a variable bound in a variant property
- Create component set with variant property "state" = "default" | "hover"
- Bind "state" property to a boolean variable
- Merge that variable
- **Expected:** Variant property binding updates

**Note:** This might not be supported by Figma's API. Need to investigate if variant properties can have variable bindings.

### Step 5: Test nested instances

**Test case 4:** Replace a variable in a nested instance
- Create component A with `fill = red-500`
- Create component B containing an instance of component A
- Create instance of component B (nested: B → A)
- Merge `red-500` into `primary-red`
- **Expected:** Nested instance inherits the updated binding
- **Count:** Should show 1 reference (component A)

### Step 6: Verify traversal depth

Currently, `walkAllNodes` recursively traverses all children. Verify this includes:
- Instance children
- Nested instance children (instance → instance → instance)
- Deeply nested groups (frame → frame → frame → instance)

### Step 7: Handle instance-specific edge cases

**Edge case 1: Detached instance**
- Create instance
- Detach from main component
- Instance now has its own bindings (not inherited)
- Merge should update the detached instance's binding

**Edge case 2: Instance swap**
- Component A has `fill = red-500`
- Component B has `fill = blue-500`
- Create instance of A, swap to B
- Merge `blue-500`
- **Expected:** Instance (now showing B) updates

## Acceptance Criteria

- [ ] Main component binding replacement affects all instances
- [ ] Instance override binding replacement affects only that instance
- [ ] Nested instances (component inside component inside instance) work correctly
- [ ] Detached instances have their bindings replaced
- [ ] Instance swap doesn't break variable replacement
- [ ] The scan count accurately reflects main component vs instance overrides
- [ ] No crashes when traversing complex instance hierarchies

## Testing Approach

1. **Create test file with instances:**
   - Main component with variable binding
   - 5 instances (3 inherit binding, 2 override it)
   - Nested instance (instance containing another instance)
   - Detached instance

2. **Run merge operation:**
   - Preview: verify scan count
   - Execute: verify replacements
   - Validate: check all instances visually

3. **Test each scenario:**
   - Main component binding (inherited)
   - Instance override binding
   - Nested instance binding
   - Detached instance binding

## Dependencies

- Spec 005: Bulk Replace & Auto-Delete Engine
- Figma Plugin API: instance and component binding behavior

## Technical Considerations

- **Performance:** Instances might cause repeated traversals if not handled carefully
- **Binding inheritance:** Need to understand Figma's binding inheritance model
- **Main component updates:** Updating a main component affects ALL instances (could be thousands)
- **Override detection:** Need to distinguish inherited bindings from override bindings

## Open Questions

1. **Count main component or instances?**
   - Option A: Count main component once (affects all instances)
   - Option B: Count each instance separately
   - **Recommendation:** Count main component once (clearer UX)

2. **Should we traverse main components?**
   - Currently, `walkAllNodes(figma.currentPage)` only traverses the page
   - Main components might be on a different page or in the local components collection
   - Do we need to scan main components separately?

3. **Variant property bindings?**
   - Can variant properties have variable bindings?
   - If yes, how do we replace them?

4. **Component property variables?**
   - New Figma feature: component properties can reference variables
   - Example: Text property with default value bound to a variable
   - Need to handle these too?

## Related Issues

- Spec 005: Bulk Replace & Auto-Delete Engine (main spec)
- Issue #015: Performance Testing (instances affect performance)
- Issue #009: Gradient Stop Replacement (similar complexity)

## Documentation Needed

Once tested, document in the README:
- "Works with component instances and variants"
- "Updating a main component's binding affects all instances"
- "Instance overrides are handled separately"
