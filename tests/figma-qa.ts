import { executeMerge } from '../src/replace';
import { scanFile } from '../src/scan';
import { nodeReferences, styleReferences } from '../src/references';

function showReport(report: unknown) {
  figma.showUI('<html><body style="font:13px system-ui;padding:16px"><h2 id="title">Running…</h2><main id="output"></main><script>onmessage=e=>{const r=e.data.pluginMessage;document.getElementById("title").textContent=r.passed?"PASS — disposable merge QA":"FAIL — disposable merge QA";const out=document.getElementById("output");for(const c of r.checks){const row=document.createElement("p");row.textContent=(c.passed?"PASS: ":"FAIL: ")+c.name;out.append(row);if(c.detail){const detail=document.createElement("pre");detail.style.whiteSpace="pre-wrap";detail.textContent=JSON.stringify(c.detail);out.append(detail)}}const meta=document.createElement("p");meta.textContent=JSON.stringify({colorDurationMs:r.colorDurationMs,before:r.before,createdNodeIds:r.createdNodeIds});out.append(meta)}</script></body></html>', { width: 650, height: 720 });
  figma.ui.postMessage(report);
}

/** Run only in a new empty file named exactly as below. Never opens or clones a user document. */
async function run() {
  if (figma.root.name !== 'Disposable - Variable Merge QA - 2026-10-16') throw new Error('Refusing to run: use the explicitly named disposable QA file.');
  await figma.loadAllPagesAsync();
  const savedReport = figma.root.getPluginData('merge-safety-qa-report');
  if (savedReport) {
    const report = JSON.parse(savedReport);
    const node = await figma.getNodeByIdAsync(report.createdNodeIds[0]);
    if (node && 'fills' in node && node.fills !== figma.mixed) {
      const paint = node.fills[0];
      const check = report.checks.find((item: { name: string }) => item.name === 'Sparse unbound fill is preserved');
      check.passed = paint.type === 'SOLID' && !paint.boundVariables?.color && Math.abs(paint.color.r - 0.8) < 0.00001 && Math.abs(paint.color.g - 0.8) < 0.00001 && Math.abs(paint.color.b - 0.8) < 0.00001;
      check.detail = { livePaint: paint, note: 'Read-only recheck: Figma normalizes unbound paint with an empty binding map.' };
      report.passed = report.checks.every((item: { passed: boolean }) => item.passed);
    }
    showReport(report);
    return;
  }
  if (figma.root.children.some(page => page.children.length) || (await figma.variables.getLocalVariablesAsync()).length || (await figma.getLocalPaintStylesAsync()).length) throw new Error('Refusing to run: fixture file must be empty. Create another empty disposable file.');
  const createdNodeIds: string[] = [];
  const checks: { name: string; passed: boolean; detail?: unknown }[] = [];
  const check = (name: string, passed: boolean, detail?: unknown) => { checks.push({ name, passed, detail }); };
  const collection = figma.variables.createVariableCollection('Disposable QA');
  const create = (name: string, type: VariableResolvedDataType, value: VariableValue) => {
    const variable = figma.variables.createVariable(name, collection, type);
    variable.scopes = type === 'COLOR' ? ['ALL_FILLS', 'STROKE_COLOR', 'EFFECT_COLOR'] : ['WIDTH_HEIGHT', 'GAP', 'EFFECT_FLOAT'];
    variable.setValueForMode(collection.defaultModeId, value);
    return variable;
  };
  const keep = create('keep-green', 'COLOR', { r: 0, g: 0.65, b: 0.3 });
  const source = create('source-red', 'COLOR', { r: 0.9, g: 0.1, b: 0.1 });
  const sourceId = source.id;
  const color = (variable: Variable): SolidPaint => figma.variables.setBoundVariableForPaint({ type: 'SOLID', color: { r: 0, g: 0, b: 0 } }, 'color', variable);
  const rect = (name: string) => {
    const node = figma.createRectangle();
    node.name = name;
    node.resize(100, 100);
    node.x = (createdNodeIds.length % 8) * 130;
    node.y = Math.floor(createdNodeIds.length / 8) * 130;
    createdNodeIds.push(node.id);
    return node;
  };
  const sparse = rect('Sparse fills + two strokes');
  sparse.fills = [{ type: 'SOLID', color: { r: 0.8, g: 0.8, b: 0.8 } }, color(source), color(keep)];
  sparse.strokes = [color(source), color(source)];
  sparse.strokeWeight = 4;
  const gradients: RectangleNode[] = [];
  for (const type of ['GRADIENT_LINEAR', 'GRADIENT_RADIAL', 'GRADIENT_ANGULAR', 'GRADIENT_DIAMOND'] as const) {
    const node = rect(type);
    node.fills = [{ type, gradientTransform: [[1, 0, 0], [0, 1, 0]], opacity: 0.8, gradientStops: [
      { position: 0, color: { r: 1, g: 0, b: 0, a: 1 }, boundVariables: { color: figma.variables.createVariableAlias(source) } },
      { position: 0.5, color: { r: 0, g: 1, b: 0, a: 1 }, boundVariables: { color: figma.variables.createVariableAlias(keep) } },
      { position: 1, color: { r: 1, g: 0, b: 0, a: 1 }, boundVariables: { color: figma.variables.createVariableAlias(source) } },
    ] }];
    gradients.push(node);
  }
  const paintStyle = figma.createPaintStyle();
  paintStyle.name = 'Disposable paint';
  paintStyle.paints = [color(source)];
  const effectStyle = figma.createEffectStyle();
  effectStyle.name = 'Disposable shadow';
  effectStyle.effects = [figma.variables.setBoundVariableForEffect({ type: 'DROP_SHADOW', color: { r: 0, g: 0, b: 0, a: 1 }, offset: { x: 2, y: 2 }, radius: 4, spread: 0, visible: true, blendMode: 'NORMAL' }, 'color', source)];
  const styled = rect('Style consumer');
  await styled.setFillStyleIdAsync(paintStyle.id);
  const shadowed = rect('Effect payload');
  shadowed.effects = effectStyle.effects;
  const semantic = create('semantic', 'COLOR', figma.variables.createVariableAlias(source));
  const before = await scanFile();
  const start = Date.now();
  const merged = await executeMerge(keep.id, [source.id]);
  const remaining = await scanFile();
  check('Color merge deletes source with no warnings', merged.deletedCount === 1 && merged.issues.length === 0, merged);
  check('No source references remain in nodes, styles, or aliases', !remaining.nodeBindings.has(sourceId) && !remaining.styleBindings.has(sourceId) && !remaining.variableAliases.has(sourceId));
  check('All four gradient types retain three bound stops', gradients.every(node => {
    const paint = (node.fills as Paint[])[0] as GradientPaint;
    return paint.gradientStops.length === 3 && paint.gradientStops.every(stop => stop.boundVariables?.color?.id === keep.id);
  }));
  check('Sparse unbound fill is preserved', !(sparse.fills as SolidPaint[])[0].boundVariables?.color && Math.abs((sparse.fills as SolidPaint[])[0].color.r - 0.8) < 0.00001);
  check('Both strokes now use keep', sparse.strokes.every(paint => paint.type === 'SOLID' && paint.boundVariables?.color?.id === keep.id));
  check('Semantic alias now uses keep', (semantic.valuesByMode[collection.defaultModeId] as VariableAlias).id === keep.id);
  check('Style consumer remains attached', styled.fillStyleId === paintStyle.id);
  const colorDurationMs = Date.now() - start;

  const numericKeep = create('keep-width', 'FLOAT', 64);
  const numericSource = create('source-width', 'FLOAT', 32);
  const numericId = numericSource.id;
  const sized = rect('Width binding');
  sized.setBoundVariable('width', numericSource);
  const grid = figma.createFrame();
  grid.name = 'Grid binding';
  grid.x = 1040;
  grid.layoutGrids = [figma.variables.setBoundVariableForLayoutGrid({ pattern: 'COLUMNS', alignment: 'MIN', count: 4, gutterSize: 8, offset: 0, sectionSize: 32, visible: true, color: { r: 1, g: 0, b: 0, a: 0.1 } }, 'sectionSize', numericSource)];
  createdNodeIds.push(grid.id);
  const gridStyle = figma.createGridStyle();
  gridStyle.name = 'Disposable grid';
  gridStyle.layoutGrids = grid.layoutGrids;
  const numeric = await executeMerge(numericKeep.id, [numericId]);
  check('Scalar and grid payloads + grid style merge', numeric.deletedCount === 1 && numeric.replacedCount === 3 && numeric.issues.length === 0, numeric);

  const componentSource = create('source-component', 'COLOR', { r: 0.2, g: 0.3, b: 1 });
  const component = figma.createComponent();
  component.name = 'Disposable component';
  component.x = 1170;
  component.fills = [color(componentSource)];
  createdNodeIds.push(component.id);
  const inherited = component.createInstance();
  inherited.x = 1300;
  createdNodeIds.push(inherited.id);
  const overridden = component.createInstance();
  overridden.x = 1430;
  overridden.fills = [color(componentSource)];
  createdNodeIds.push(overridden.id);
  const componentResult = await executeMerge(keep.id, [componentSource.id]);
  check('Component and instance bindings merge safely', componentResult.deletedCount === 1 && componentResult.issues.length === 0 && nodeReferences(inherited).every(ref => ref.id === keep.id) && nodeReferences(overridden).every(ref => ref.id === keep.id), componentResult);

  const blockedSource = create('source-text-range', 'FLOAT', 14);
  const blockedId = blockedSource.id;
  await figma.loadFontAsync({ family: 'Inter', style: 'Regular' });
  const text = figma.createText();
  text.name = 'Unsupported text range - source retained';
  text.characters = 'Mixed range';
  text.x = 200;
  text.y = 260;
  createdNodeIds.push(text.id);
  text.setRangeBoundVariable(0, 5, 'fontSize', blockedSource);
  const blocked = await executeMerge(numericKeep.id, [blockedId]);
  check('Unsupported text range safely retains source', blocked.deletedCount === 0 && blocked.replacedCount === 0 && blocked.issues.length > 0 && (await figma.variables.getVariableByIdAsync(blockedId)) !== null, blocked);

  // B-02: a binding that covers the whole text layer is rewritten with the range setter.
  const wholeKeep = create('keep-font-size', 'FLOAT', 16);
  const wholeSource = create('source-font-size', 'FLOAT', 14);
  wholeKeep.scopes = ['FONT_SIZE'];
  wholeSource.scopes = ['FONT_SIZE'];
  const whole = figma.createText();
  whole.name = 'Whole-layer font size - rewritten';
  whole.characters = 'Whole layer';
  whole.x = 200;
  whole.y = 300;
  createdNodeIds.push(whole.id);
  whole.setRangeBoundVariable(0, whole.characters.length, 'fontSize', wholeSource);
  const wholeResult = await executeMerge(wholeKeep.id, [wholeSource.id]);
  const wholeAfter = whole.getRangeBoundVariable(0, whole.characters.length, 'fontSize');
  check('Whole-layer text font size is rewritten (B-02)', wholeResult.outcome === 'complete' && wholeResult.replacedCount === 1 && wholeAfter !== figma.mixed && wholeAfter?.id === wholeKeep.id, wholeResult);

  const report = { fileName: figma.root.name, fileKey: figma.fileKey, passed: checks.every(check => check.passed), checks, colorDurationMs,
    before: { nodes: before.nodeBindings.get(sourceId), styles: before.styleBindings.get(sourceId), aliases: before.variableAliases.get(sourceId) },
    createdNodeIds, styleIds: [paintStyle.id, effectStyle.id, gridStyle.id], remainingStyleBindings: (await styleReferences()).length };
  figma.root.setPluginData('merge-safety-qa-report', JSON.stringify(report));
  figma.viewport.scrollAndZoomIntoView(figma.currentPage.children);
  showReport(report);
}
run().catch(error => {
  figma.showUI(`<pre>${String(error).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`, { width: 520, height: 180 });
  console.error(error);
});
