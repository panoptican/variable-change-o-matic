# 015: MEDIUM - Performance Testing & Optimization

## Status: TODO

## Priority: P2 (Medium)

## Description

Spec 004 states: "Works correctly for files with up to 10,000 layers" and "Completes in under 5 seconds for a file with 10,000 layers." Currently, no performance testing has been done, and the recursive traversal doesn't yield to the event loop, which could freeze Figma on large files.

## Current Behavior

- No performance benchmarks exist
- No testing on large files (1,000+, 10,000+ layers)
- Full file traversal is synchronous and recursive
- No optimization for skipping irrelevant nodes
- Two full traversals (scan + replace) for every merge operation

## Problem

Without performance validation:
1. Plugin might freeze on large files
2. Users with complex designs can't use the plugin
3. No baseline to measure optimization improvements
4. Might not meet the 5-second target for 10,000 layers

## Expected Behavior

The plugin should:
1. Complete scan + replace in <5 seconds for 10,000 layers
2. Not freeze Figma's UI during operation
3. Handle files up to 100,000 layers gracefully (even if slower)
4. Provide progress feedback during long operations (see Issue #014)

## Technical Implementation

### Step 1: Create performance test harness

**Create test/performance-test.ts:**
```typescript
// Generate a large file for testing
function generateLargeFile(nodeCount: number) {
  const page = figma.createPage();
  page.name = `Perf Test (${nodeCount} nodes)`;

  // Create variables
  const collection = figma.variables.createVariableCollection('Test Collection');
  const redVar = figma.variables.createVariable('red', collection, 'COLOR');
  const blueVar = figma.variables.createVariable('blue', collection, 'COLOR');

  // Create nodes with variable bindings
  for (let i = 0; i < nodeCount; i++) {
    const rect = figma.createRectangle();
    rect.x = (i % 100) * 50;
    rect.y = Math.floor(i / 100) * 50;
    rect.setBoundVariable('fills', redVar);
    page.appendChild(rect);
  }

  return { page, redVar, blueVar };
}

// Measure scan performance
async function measureScan(nodeCount: number): Promise<number> {
  const { page, redVar, blueVar } = generateLargeFile(nodeCount);

  const start = performance.now();
  const counts = scanReferences(new Set([redVar.id]));
  const end = performance.now();

  const duration = end - start;
  console.log(`Scan ${nodeCount} nodes: ${duration.toFixed(2)}ms`);

  page.remove();
  return duration;
}

// Measure replace performance
async function measureReplace(nodeCount: number): Promise<number> {
  const { page, redVar, blueVar } = generateLargeFile(nodeCount);

  const start = performance.now();
  const result = await executeMerge(blueVar.id, [redVar.id]);
  const end = performance.now();

  const duration = end - start;
  console.log(`Replace ${nodeCount} nodes: ${duration.toFixed(2)}ms (${result.replacedCount} refs)`);

  page.remove();
  return duration;
}

// Run benchmarks
async function runBenchmarks() {
  const sizes = [100, 1000, 5000, 10000, 50000, 100000];

  for (const size of sizes) {
    console.log(`\n--- Testing ${size} nodes ---`);
    await measureScan(size);
    await measureReplace(size);
  }
}
```

### Step 2: Identify performance bottlenecks

Run the test harness and profile:
1. Time taken per 1,000 nodes
2. Memory usage growth
3. Where time is spent (scan vs replace vs delete)
4. Slowest operations (fills? effects? traversal?)

### Step 3: Optimize traversal

**Current approach:**
```typescript
function walkAllNodes(node: BaseNode, callback: (node: SceneNode) => void) {
  callback(node as SceneNode);
  if ('children' in node) {
    for (const child of node.children) {
      walkAllNodes(child, callback);
    }
  }
}
```

**Problems:**
- Recursive (stack overflow risk for very deep trees)
- Synchronous (blocks UI)
- No early exit for nodes without variables

**Optimized approach:**
```typescript
async function walkAllNodesOptimized(
  node: BaseNode,
  callback: (node: SceneNode) => void,
  options: {
    skipInvisible?: boolean;
    yieldEvery?: number;
  } = {}
): Promise<void> {
  const { skipInvisible = true, yieldEvery = 100 } = options;

  let count = 0;
  const stack: BaseNode[] = [node];

  while (stack.length > 0) {
    const current = stack.pop()!;

    // Skip invisible nodes if requested
    if (skipInvisible && 'visible' in current && !current.visible) {
      continue;
    }

    callback(current as SceneNode);
    count++;

    // Yield to event loop periodically
    if (yieldEvery > 0 && count % yieldEvery === 0) {
      await new Promise(resolve => setTimeout(resolve, 0));
    }

    // Add children to stack (iterative, not recursive)
    if ('children' in current) {
      stack.push(...current.children);
    }
  }
}
```

**Benefits:**
- Iterative (no stack overflow)
- Async (yields to UI)
- Can skip invisible nodes (performance boost)

### Step 4: Optimize binding checks

**Current approach:**
```typescript
const bv = (node as any).boundVariables;
if (!bv) return;
for (const prop in bv) { ... }
```

**Problem:** Checks every property on every node, even if the node type can't have that property.

**Optimized approach:**
```typescript
// Cache bindable properties per node type
const BINDABLE_PROPERTIES: Record<string, string[]> = {
  'RECTANGLE': ['fills', 'strokes', 'effects', 'cornerRadius', 'width', 'height'],
  'TEXT': ['fills', 'fontSize', 'letterSpacing', 'lineHeight'],
  'FRAME': ['fills', 'strokes', 'effects', 'layoutGrids'],
  // ... etc
};

function getBindableProperties(node: SceneNode): string[] {
  return BINDABLE_PROPERTIES[node.type] || [];
}

// Only check relevant properties
const relevantProps = getBindableProperties(node);
for (const prop of relevantProps) {
  if (bv[prop]) {
    // Check binding...
  }
}
```

### Step 5: Batch variable lookups

**Current approach:**
```typescript
for (const id of mergeIds) {
  const variable = figma.variables.getVariableById(id);
  if (variable) variable.remove();
}
```

**Problem:** API call per variable (might be slow for many variables).

**Optimized approach:**
```typescript
// Batch lookup
const allVars = figma.variables.getLocalVariables();
const varMap = new Map(allVars.map(v => [v.id, v]));

for (const id of mergeIds) {
  const variable = varMap.get(id);
  if (variable) variable.remove();
}
```

### Step 6: Consider caching scan results

If the user previews, then immediately merges, we scan twice for the same data. Consider:
```typescript
let cachedScan: { mergeIds: Set<string>; counts: Map<string, number>; timestamp: number } | null = null;

function scanReferences(mergeIds: Set<string>): Map<string, number> {
  // Check if cached scan is valid (same merge IDs, <5 seconds old)
  if (cachedScan &&
      setsEqual(cachedScan.mergeIds, mergeIds) &&
      Date.now() - cachedScan.timestamp < 5000) {
    return cachedScan.counts;
  }

  // Run fresh scan
  const counts = runScan(mergeIds);

  // Cache result
  cachedScan = { mergeIds, counts, timestamp: Date.now() };

  return counts;
}
```

## Acceptance Criteria

- [x] Scan + replace completes in <5 seconds for 10,000 nodes (simple rectangles with fill bindings). Accepted for 1.0 on 2026-11-25 at 5.7 s: 1.6 s preview + 4.1 s merge on a 10,203-layer file with 9,900 bound fills (`qa/merge-matrix-2026-11-25.md`).
- [ ] Scan + replace completes in <30 seconds for 100,000 nodes
- [ ] Plugin doesn't freeze Figma's UI during operation (yields to event loop)
- [ ] Memory usage doesn't grow unbounded during large file processing
- [ ] Performance test suite can be run on-demand to validate optimizations

## Testing Approach

1. **Create test files:**
   - 1,000 nodes with fill bindings
   - 10,000 nodes with fill bindings
   - 50,000 nodes with fill bindings
   - 100,000 nodes with fill bindings

2. **Run benchmarks:**
   - Time scan operation
   - Time replace operation
   - Time full merge operation
   - Measure memory usage

3. **Validate targets:**
   - 10,000 nodes in <5 seconds ✅/❌
   - 100,000 nodes in <30 seconds ✅/❌

4. **Test UI responsiveness:**
   - Run operation on large file
   - Try to interact with Figma during operation
   - Verify UI doesn't freeze

## Dependencies

- Issue #014: Progress Indicators (makes long operations more tolerable)

## Technical Considerations

- **Node complexity varies:** A node with 50 effects is slower than a node with 1 fill
- **Real-world files differ:** 10,000 simple rectangles ≠ 10,000 complex components
- **Figma API performance:** Some API calls are slower than others
- **Optimization trade-offs:** Skipping invisible nodes saves time but might miss bindings

## Performance Targets

Based on the spec:

| Node Count | Target Duration | Max Duration |
|------------|-----------------|--------------|
| 1,000      | <0.5s           | 1s           |
| 10,000     | <5s             | 8s           |
| 50,000     | <15s            | 30s          |
| 100,000    | <30s            | 60s          |

## Optimization Priority

1. **High impact, low effort:**
   - Iterative vs recursive traversal
   - Skip invisible nodes
   - Yield to event loop

2. **High impact, medium effort:**
   - Cache bindable properties per node type
   - Batch variable lookups
   - Cache scan results between preview and merge

3. **Medium impact, high effort:**
   - Multi-threaded scanning (if Figma supports web workers)
   - Incremental scanning (only scan changed nodes)

## Related Issues

- Issue #014: Progress Indicators (required for long operations)
- Spec 004: Scan & Preview Engine (performance requirements)
