import { isBoundVariableAlias } from './type-guards';
import type { IssueKind } from './issues';

/** One actual binding, not an entry in Figma's aggregate node binding arrays. */
export interface VariableReference {
  id: string;
  location: string;
  read: () => unknown;
  replace?: (keep: Variable) => void;
  /** The layer holding a node reference, so the window can select it. */
  nodeId?: string;
  /** The field within that layer, such as `.fills[0].color`. */
  path?: string;
  /**
   * The variable scope this use falls under, where Figma has one (B-07): a merge is refused
   * when the keep variable isn't scoped for it. Undefined for uses scopes don't govern,
   * such as aliases, paint and grid styles, and layout grids.
   */
  scope?: VariableScope;
  /**
   * Async work that must finish before `replace` can run, such as loading a text layer's
   * fonts. It reads but never changes the file, so it runs before the merge's undo step.
   */
  prepare?: (keep: Variable, loadFont: (font: FontName) => Promise<void>) => Promise<void>;
  /** Why a reference without `replace` can't be rewritten, when there is more to say than "unsupported". */
  blocked?: { kind: IssueKind; detail: string };
}

const NODE_FIELDS = new Set<VariableBindableNodeField>([
  'height', 'width', 'characters', 'itemSpacing', 'paddingLeft', 'paddingRight',
  'paddingTop', 'paddingBottom', 'visible', 'topLeftRadius', 'topRightRadius',
  'bottomLeftRadius', 'bottomRightRadius', 'minWidth', 'maxWidth', 'minHeight',
  'maxHeight', 'counterAxisSpacing', 'strokeWeight', 'strokeTopWeight',
  'strokeRightWeight', 'strokeBottomWeight', 'strokeLeftWeight', 'opacity', 'gridRowGap', 'gridColumnGap',
]);
/** The scope each bindable layer field falls under; `visible` (boolean) has none. */
const NODE_FIELD_SCOPES: Partial<Record<VariableBindableNodeField, VariableScope>> = {
  width: 'WIDTH_HEIGHT', height: 'WIDTH_HEIGHT', minWidth: 'WIDTH_HEIGHT', maxWidth: 'WIDTH_HEIGHT', minHeight: 'WIDTH_HEIGHT', maxHeight: 'WIDTH_HEIGHT',
  itemSpacing: 'GAP', counterAxisSpacing: 'GAP', paddingLeft: 'GAP', paddingRight: 'GAP', paddingTop: 'GAP', paddingBottom: 'GAP', gridRowGap: 'GAP', gridColumnGap: 'GAP',
  topLeftRadius: 'CORNER_RADIUS', topRightRadius: 'CORNER_RADIUS', bottomLeftRadius: 'CORNER_RADIUS', bottomRightRadius: 'CORNER_RADIUS',
  strokeWeight: 'STROKE_FLOAT', strokeTopWeight: 'STROKE_FLOAT', strokeRightWeight: 'STROKE_FLOAT', strokeBottomWeight: 'STROKE_FLOAT', strokeLeftWeight: 'STROKE_FLOAT',
  opacity: 'OPACITY', characters: 'TEXT_CONTENT',
};
export const TEXT_FIELD_SCOPES: Record<VariableBindableTextField, VariableScope> = {
  fontFamily: 'FONT_FAMILY', fontStyle: 'FONT_STYLE', fontWeight: 'FONT_WEIGHT', fontSize: 'FONT_SIZE',
  lineHeight: 'LINE_HEIGHT', letterSpacing: 'LETTER_SPACING', paragraphSpacing: 'PARAGRAPH_SPACING', paragraphIndent: 'PARAGRAPH_INDENT',
};
const FRAME_LIKE = new Set<string>(['FRAME', 'COMPONENT', 'COMPONENT_SET', 'INSTANCE', 'SECTION']);

/** Figma scopes fills by the kind of layer they're on. */
function fillScope(node: SceneNode): VariableScope {
  if (node.type === 'TEXT') return 'TEXT_FILL';
  return FRAME_LIKE.has(node.type) ? 'FRAME_FILL' : 'SHAPE_FILL';
}

const TEXT_FIELDS = new Set<VariableBindableTextField>([
  'fontFamily', 'fontStyle', 'fontWeight', 'fontSize', 'lineHeight', 'letterSpacing',
  'paragraphSpacing', 'paragraphIndent',
]);
const EFFECT_FIELDS = new Set<VariableBindableEffectField>(['color', 'radius', 'spread', 'offsetX', 'offsetY']);
const GRID_FIELDS = new Set<VariableBindableLayoutGridField>(['sectionSize', 'count', 'offset', 'gutterSize']);

function object(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : undefined;
}

function hasEntries(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  const record = object(value);
  return record ? Object.keys(record).length > 0 : value !== undefined && value !== null;
}

/** Preserve evidence for shapes we cannot mutate safely, including prototype IDs. */
function unsupported(value: unknown, location: string, refs: VariableReference[]): void {
  if (isBoundVariableAlias(value)) {
    refs.push({ id: value.id, location, read: () => value });
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => unsupported(item, `${location}[${index}]`, refs));
    return;
  }
  const record = object(value);
  if (!record) return;
  for (const [key, item] of Object.entries(record)) {
    if ((key === 'variableId' || (record.type === 'VARIABLE_ALIAS' && key === 'value')) && typeof item === 'string') {
      refs.push({ id: item, location: `${location}.${key}`, read: () => ({ type: 'VARIABLE_ALIAS', id: item }) });
    } else unsupported(item, `${location}.${key}`, refs);
  }
}

/** Newer Figma value forms may contain aliases beyond the locked typings. */
export function referencesInValue(value: unknown, location: string): VariableReference[] {
  const refs: VariableReference[] = [];
  unsupported(value, location, refs);
  return refs;
}

export async function variableDependencies(variable: Variable, collections?: readonly VariableCollection[]): Promise<string[]> {
  const refs = referencesInValue(variable.valuesByMode, `Variable "${variable.name}"`);
  const allCollections = collections ?? await figma.variables.getLocalVariableCollectionsAsync();
  for (const collection of allCollections) {
    if ('variableOverrides' in collection) {
      refs.push(...referencesInValue(object(collection.variableOverrides)?.[variable.id], `Collection "${collection.name}".variableOverrides.${variable.id}`));
    }
  }
  return refs.map(ref => ref.id);
}

function paints(read: () => readonly Paint[], write: (value: Paint[]) => void, location: string, refs: VariableReference[], scope?: VariableScope): void {
  read().forEach((paint, index) => {
    if (paint.type === 'SOLID') {
      for (const [field, binding] of Object.entries(paint.boundVariables ?? {})) {
        if (field !== 'color' || !isBoundVariableAlias(binding)) {
          unsupported(binding, `${location}[${index}].${field}`, refs);
          continue;
        }
        refs.push({ id: binding.id, location: `${location}[${index}].color`, scope,
          read: () => (read()[index] as SolidPaint)?.boundVariables?.color,
          replace: keep => {
            const next = [...read()];
            const current = next[index];
            if (current?.type !== 'SOLID') throw new Error('Paint changed since inspection');
            next[index] = figma.variables.setBoundVariableForPaint(current, 'color', keep);
            write(next);
          },
        });
      }
    } else if ('gradientStops' in paint) {
      paint.gradientStops.forEach((stop, stopIndex) => {
        for (const [field, binding] of Object.entries(stop.boundVariables ?? {})) {
          if (field !== 'color' || !isBoundVariableAlias(binding)) {
            unsupported(binding, `${location}[${index}].gradientStops[${stopIndex}].${field}`, refs);
            continue;
          }
          refs.push({ id: binding.id, location: `${location}[${index}].gradientStops[${stopIndex}].color`, scope,
            read: () => (read()[index] as GradientPaint)?.gradientStops?.[stopIndex]?.boundVariables?.color,
            replace: keep => {
              const next = [...read()];
              const current = next[index];
              if (!current || !('gradientStops' in current) || !current.gradientStops[stopIndex]) throw new Error('Gradient changed since inspection');
              const stops = [...current.gradientStops];
              stops[stopIndex] = { ...stops[stopIndex], boundVariables: { ...stops[stopIndex].boundVariables, color: { type: 'VARIABLE_ALIAS', id: keep.id } } };
              next[index] = { ...current, gradientStops: stops };
              write(next);
            },
          });
        }
      });
      // Future/unknown gradient-level binding fields must not disappear from the audit.
      unsupported(object(paint)?.boundVariables, `${location}[${index}].boundVariables`, refs);
    } else unsupported(object(paint)?.boundVariables, `${location}[${index}].boundVariables`, refs);
  });
}

function effects(read: () => readonly Effect[], write: (value: Effect[]) => void, location: string, refs: VariableReference[]): void {
  read().forEach((effect, index) => {
    for (const [field, binding] of Object.entries(object(effect)?.boundVariables ?? {})) {
      if (!isBoundVariableAlias(binding) || !EFFECT_FIELDS.has(field as VariableBindableEffectField)) {
        unsupported(binding, `${location}[${index}].${field}`, refs);
        continue;
      }
      refs.push({ id: binding.id, location: `${location}[${index}].${field}`, scope: field === 'color' ? 'EFFECT_COLOR' : 'EFFECT_FLOAT',
        read: () => object(object(read()[index])?.boundVariables)?.[field],
        replace: keep => {
          const next = [...read()];
          next[index] = figma.variables.setBoundVariableForEffect(next[index], field as VariableBindableEffectField, keep);
          write(next);
        },
      });
    }
  });
}

function grids(read: () => readonly LayoutGrid[], write: (value: LayoutGrid[]) => void, location: string, refs: VariableReference[]): void {
  read().forEach((grid, index) => {
    for (const [field, binding] of Object.entries(grid.boundVariables ?? {})) {
      if (!isBoundVariableAlias(binding) || !GRID_FIELDS.has(field as VariableBindableLayoutGridField)) {
        unsupported(binding, `${location}[${index}].${field}`, refs);
        continue;
      }
      refs.push({ id: binding.id, location: `${location}[${index}].${field}`,
        read: () => object(read()[index]?.boundVariables)?.[field],
        replace: keep => {
          const next = [...read()];
          next[index] = figma.variables.setBoundVariableForLayoutGrid(next[index], field as VariableBindableLayoutGridField, keep);
          write(next);
        },
      });
    }
  });
}

/** Every font in a text layer, or its one font when it is empty. */
function textFonts(node: TextNode): FontName[] {
  const length = node.characters.length;
  if (length) return node.getRangeAllFontNames(0, length);
  return node.fontName === figma.mixed ? [] : [node.fontName];
}

/** A variable's value where it is used: through a layer's modes, or for a style, its first mode, following aliases. */
async function valueFor(variable: Variable, consumer?: SceneNode): Promise<unknown> {
  if (consumer) return variable.resolveForConsumer(consumer).value;
  let current: Variable | null = variable;
  for (let hop = 0; current && hop < 10; hop++) {
    const value: unknown = Object.values(current.valuesByMode)[0];
    if (!isBoundVariableAlias(value)) return value;
    current = await figma.variables.getVariableByIdAsync(value.id);
  }
  return undefined;
}

/**
 * B-02: Figma rewrites text only once every font it will use is loaded. That is the text's
 * own fonts, and when a family, style or weight binding changes value, the font it switches
 * to. Family and style name that font; a weight maps to a style name that can't be
 * predicted, so every installed style of the text's families is loaded instead.
 */
async function loadFontsFor(fonts: FontName[], field: string, sourceId: string, keep: Variable, loadFont: (font: FontName) => Promise<void>, consumer?: SceneNode): Promise<void> {
  await Promise.all(fonts.map(loadFont));
  if (field !== 'fontFamily' && field !== 'fontStyle' && field !== 'fontWeight') return;
  const [next, source] = await Promise.all([valueFor(keep, consumer), figma.variables.getVariableByIdAsync(sourceId)]);
  if (source && (await valueFor(source, consumer)) === next) return;
  if (field === 'fontWeight') {
    const families = new Set(fonts.map(font => font.family));
    const available = await figma.listAvailableFontsAsync();
    await Promise.all(available.filter(font => families.has(font.fontName.family)).map(font => loadFont(font.fontName)));
  } else if (typeof next === 'string') {
    await Promise.all(fonts.map(font => loadFont(field === 'fontFamily' ? { family: next, style: font.style } : { family: font.family, style: next })));
  }
}

/**
 * B-02: a text layer reports each typography field as a list of the variables bound across
 * its ranges. When the whole text uses one variable for the field, it is rewritten over the
 * full length with the range setter and verified the same way. Anything else (several
 * variables, a partly bound range, empty text, a missing font) stays a safe stop.
 */
function textReferences(node: TextNode, field: VariableBindableTextField, binding: unknown[], location: string, refs: VariableReference[]): void {
  const block = (detail: string, kind: IssueKind = 'unsupported') => {
    const start = refs.length;
    unsupported(binding, location, refs);
    for (const ref of refs.slice(start)) {
      ref.location = location;
      ref.blocked = { kind, detail };
    }
  };
  const [only] = binding;
  if (binding.length !== 1 || !isBoundVariableAlias(only)) return block('Parts of the text use different variables. Only a binding that covers the whole layer can be rewritten.');
  let length: number;
  let whole: unknown;
  try {
    length = node.characters.length;
    if (length === 0) return block('The text layer is empty, so its binding can’t be rewritten.');
    if (node.hasMissingFont) return block('The layer uses a font that isn’t available here, so its text can’t be changed.', 'font');
    // Part of the binding may come through a text style, which the merge rewrites on its own.
    if (node.textStyleId === figma.mixed) return block('Parts of the text use different text styles, so its binding can’t be rewritten across the whole layer.');
    whole = node.getRangeBoundVariable(0, length, field);
  } catch {
    return block('The layer’s text ranges couldn’t be read.');
  }
  if (!isBoundVariableAlias(whole) || whole.id !== only.id) return block('Only part of the text uses this variable. Only a binding that covers the whole layer can be rewritten.');
  refs.push({ id: only.id, location, scope: TEXT_FIELD_SCOPES[field],
    read: () => {
      const current = node.characters.length;
      return current ? node.getRangeBoundVariable(0, current, field) : undefined;
    },
    prepare: (keep, loadFont) => loadFontsFor(textFonts(node), field, only.id, keep, loadFont, node),
    replace: keep => node.setRangeBoundVariable(0, node.characters.length, field, keep),
  });
}

/** Called for a layer whose bindings could not all be read, instead of aborting the walk. */
export type UnreadableCallback = (location: string, error: unknown, nodeId: string) => void;

/**
 * Every variable reference on one layer. Without `onUnreadable`, a read Figma refuses
 * throws as before; with it, the layer is reported and the walk goes on. Callers must
 * treat a reported layer as possibly holding any variable, and must not delete one.
 */
export function nodeReferences(node: SceneNode, onUnreadable?: UnreadableCallback): VariableReference[] {
  if (!onUnreadable) return inspectNode(node);
  try {
    return inspectNode(node);
  } catch (error) {
    let location = node.id;
    try { location = `Node "${node.name}" (${node.id})`; } catch { /* the id alone still finds it */ }
    onUnreadable(location, error, node.id);
    return [];
  }
}

/**
 * Stands in for the layer description while inspecting. Reading a layer's name and id
 * costs two calls into Figma, and most layers have no bindings, so the real description
 * is built only for layers that turn out to have references.
 */
const PENDING_LOCATION = '\u0000node';

function inspectNode(node: SceneNode): VariableReference[] {
  const refs = inspectNodeBindings(node);
  if (refs.length) {
    const location = `Node "${node.name}" (${node.id})`;
    for (const ref of refs) {
      ref.path = ref.location.slice(PENDING_LOCATION.length);
      ref.location = location + ref.path;
      ref.nodeId = node.id;
    }
  }
  return refs;
}

function inspectNodeBindings(node: SceneNode): VariableReference[] {
  const refs: VariableReference[] = [];
  const location = PENDING_LOCATION;
  const summary = 'boundVariables' in node ? node.boundVariables : undefined;
  const handled = new Set<string>();
  const inspectArray = (field: string, inspect: () => void) => {
    // Figma lists every binding in an array field in the layer's summary, including
    // gradient-stop colors nested inside a paint. Checked on 2026-11-15: all four
    // gradient types on fills and strokes in a blank file, plus 50 bound gradients and
    // 65,199 bound solid paints in a real file; none missing. See merge-safety-verification.md.
    // An empty summary therefore means no bindings, and the costly read is skipped.
    if (!hasEntries(object(summary)?.[field])) {
      handled.add(field);
      return;
    }
    const start = refs.length;
    inspect();
    // Summary arrays are not indexed by paint/effect positions. Keep unexplained IDs.
    const known = new Set(refs.slice(start).map(ref => ref.id));
    const extra: VariableReference[] = [];
    unsupported(object(summary)?.[field], `${location}.${field}`, extra);
    refs.push(...extra.filter(ref => !known.has(ref.id)));
    handled.add(field);
  };
  if ('fills' in node) inspectArray('fills', () => node.fills !== figma.mixed && paints(() => node.fills as readonly Paint[], value => { node.fills = value; }, `${location}.fills`, refs, fillScope(node)));
  if ('strokes' in node) inspectArray('strokes', () => paints(() => node.strokes, value => { node.strokes = value; }, `${location}.strokes`, refs, 'STROKE_COLOR'));
  if ('effects' in node) inspectArray('effects', () => effects(() => node.effects, value => { node.effects = value; }, `${location}.effects`, refs));
  if ('layoutGrids' in node) inspectArray('layoutGrids', () => grids(() => node.layoutGrids, value => { node.layoutGrids = value; }, `${location}.layoutGrids`, refs));
  for (const [field, binding] of Object.entries(summary ?? {})) {
    if (handled.has(field)) continue;
    if (node.type === 'TEXT' && TEXT_FIELDS.has(field as VariableBindableTextField) && Array.isArray(binding)) {
      textReferences(node, field as VariableBindableTextField, binding, `${location}.${field}`, refs);
    } else if (isBoundVariableAlias(binding) && NODE_FIELDS.has(field as VariableBindableNodeField) && 'setBoundVariable' in node) {
      refs.push({ id: binding.id, location: `${location}.${field}`, scope: NODE_FIELD_SCOPES[field as VariableBindableNodeField],
        read: () => object(node.boundVariables)?.[field],
        // Changing a text layer's content needs its fonts loaded.
        prepare: node.type === 'TEXT' && field === 'characters' ? (keep, loadFont) => loadFontsFor(textFonts(node), field, binding.id, keep, loadFont) : undefined,
        replace: keep => node.setBoundVariable(field as VariableBindableNodeField, keep),
      });
    } else unsupported(binding, `${location}.${field}`, refs);
  }
  // These references are outside node.boundVariables or only summarized there.
  if ('componentPropertyDefinitions' in node && (node.type !== 'COMPONENT' || node.parent?.type !== 'COMPONENT_SET')) unsupported(node.componentPropertyDefinitions, `${location}.componentPropertyDefinitions`, refs);
  if ('componentProperties' in node) {
    try {
      unsupported(node.componentProperties, `${location}.componentProperties`, refs);
    } catch {
      // Figma throws here for an instance whose component set has errors. Variables
      // bound to its properties still appear in boundVariables.componentProperties,
      // which the summary loop above has already recorded, so nothing is missed.
    }
  }
  if ('reactions' in node) unsupported(node.reactions, `${location}.reactions`, refs);
  return refs;
}

export async function styleReferences(): Promise<VariableReference[]> {
  const refs: VariableReference[] = [];
  const inspectStyle = (style: PaintStyle | EffectStyle | GridStyle, field: string, inspect: () => void) => {
    const start = refs.length;
    inspect();
    const known = new Set(refs.slice(start).map(ref => ref.id));
    for (const [summaryField, binding] of Object.entries(style.boundVariables ?? {})) {
      const extra: VariableReference[] = [];
      unsupported(binding, `Style "${style.name}".${summaryField}`, extra);
      refs.push(...extra.filter(ref => summaryField !== field || !known.has(ref.id)));
    }
  };
  const [paintStyles, effectStyles, gridStyles, textStyles] = await Promise.all([
    figma.getLocalPaintStylesAsync(),
    figma.getLocalEffectStylesAsync(),
    figma.getLocalGridStylesAsync(),
    figma.getLocalTextStylesAsync(),
  ]);
  for (const style of paintStyles) inspectStyle(style, 'paints', () => paints(() => style.paints, value => { style.paints = value; }, `Paint style "${style.name}".paints`, refs));
  for (const style of effectStyles) inspectStyle(style, 'effects', () => effects(() => style.effects, value => { style.effects = value; }, `Effect style "${style.name}".effects`, refs));
  for (const style of gridStyles) inspectStyle(style, 'layoutGrids', () => grids(() => style.layoutGrids, value => { style.layoutGrids = value; }, `Grid style "${style.name}".layoutGrids`, refs));
  for (const style of textStyles) {
    for (const [field, binding] of Object.entries(style.boundVariables ?? {})) {
      if (isBoundVariableAlias(binding) && TEXT_FIELDS.has(field as VariableBindableTextField)) {
        refs.push({ id: binding.id, location: `Text style "${style.name}".${field}`, scope: TEXT_FIELD_SCOPES[field as VariableBindableTextField],
          read: () => object(style.boundVariables)?.[field],
          prepare: (keep, loadFont) => loadFontsFor([style.fontName], field, binding.id, keep, loadFont),
          replace: keep => style.setBoundVariable(field as VariableBindableTextField, keep),
        });
      } else unsupported(binding, `Text style "${style.name}".${field}`, refs);
    }
  }
  return refs;
}

export async function aliasReferences(exclude = new Set<string>()): Promise<VariableReference[]> {
  const refs: VariableReference[] = [];
  const [variables, collections] = await Promise.all([
    figma.variables.getLocalVariablesAsync(),
    figma.variables.getLocalVariableCollectionsAsync(),
  ]);
  for (const variable of variables) {
    for (const [mode, value] of Object.entries(variable.valuesByMode)) {
      if (!isBoundVariableAlias(value)) {
        // Composed color and future nested aliases are visible but not safely editable yet.
        refs.push(...referencesInValue(value, `Variable "${variable.name}", mode ${mode}`));
        continue;
      }
      if (exclude.has(variable.id)) continue;
      refs.push({ id: value.id, location: `Variable "${variable.name}", mode ${mode}`,
        read: () => variable.valuesByMode[mode],
        replace: keep => variable.setValueForMode(mode, { type: 'VARIABLE_ALIAS', id: keep.id }),
      });
    }
  }
  for (const collection of collections) {
    if ('variableOverrides' in collection) {
      refs.push(...referencesInValue(collection.variableOverrides, `Collection "${collection.name}".variableOverrides`));
    }
  }
  return refs;
}
