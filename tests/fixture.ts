/** A small stand-in for the Figma plugin API, enough for the merge and preview engines. */
export const alias = (id: string) => ({ type: 'VARIABLE_ALIAS', id });
export const solid = (id?: string) => ({ type: 'SOLID', color: { r: 1, g: 0, b: 0 }, ...(id ? { boundVariables: { color: alias(id) } } : {}) });

export function fixture(nodes: any[] = [], styles: any[] = []) {
  for (const node of nodes) {
    const descriptor = Object.getOwnPropertyDescriptor(node, 'boundVariables');
    if (descriptor?.get) continue;
    const original = node.boundVariables ?? {};
    const arrayFields = ['fills', 'strokes', 'effects', 'layoutGrids'].filter(field => field in node);
    if (!arrayFields.length) continue;
    const ids = (value: any): any[] => {
      if (value?.type === 'VARIABLE_ALIAS' && typeof value.id === 'string') return [value];
      if (Array.isArray(value)) return value.flatMap(ids);
      if (value && typeof value === 'object') return Object.values(value).flatMap(ids);
      return [];
    };
    Object.defineProperty(node, 'boundVariables', { get: () => ({ ...original, ...Object.fromEntries(arrayFields.map(field => [field, ids(node[field])])) }) });
  }
  for (const style of styles) {
    const field = style.type === 'PAINT' ? 'paints' : style.type === 'EFFECT' ? 'effects' : 'layoutGrids';
    if (!style[field]?.some((item: any) => item.boundVariables)) continue;
    Object.defineProperty(style, 'boundVariables', { get: () => ({ [field]: style[field].flatMap((item: any) => Object.values(item.boundVariables ?? {})) }) });
  }
  const removed: string[] = [];
  const variables = new Map<string, any>();
  const variable = (id: string, valuesByMode: any = { mode: { r: 1, g: 0, b: 0 } }) => {
    const value = { id, name: id, resolvedType: 'COLOR', remote: false, valuesByMode, scopes: ['ALL_SCOPES'] as string[],
      publishStatus: 'UNPUBLISHED', async getPublishStatusAsync() { return this.publishStatus; },
      setValueForMode(mode: string, value: any) { this.valuesByMode = { ...this.valuesByMode, [mode]: value }; },
      remove() { removed.push(id); variables.delete(id); } };
    variables.set(id, value);
    return value;
  };
  const keep = variable('keep');
  const source = variable('source');
  const api = {
    mixed: Symbol('mixed'), skipInvisibleInstanceChildren: true,
    commitUndo() {},
    root: { children: [{ children: nodes }] },
    variables: {
      getVariableById: (id: string) => variables.get(id) ?? null,
      getLocalVariables: () => [...variables.values()],
      getLocalVariableCollections: (): any[] => [],
      setBoundVariableForPaint: (paint: any, field: string, value: any) => ({ ...paint, boundVariables: { ...paint.boundVariables, [field]: alias(value.id) } }),
      setBoundVariableForEffect: (effect: any, field: string, value: any) => ({ ...effect, boundVariables: { ...effect.boundVariables, [field]: alias(value.id) } }),
      setBoundVariableForLayoutGrid: (grid: any, field: string, value: any) => ({ ...grid, boundVariables: { ...grid.boundVariables, [field]: alias(value.id) } }),
    },
    getLocalTextStyles: () => styles.filter(s => s.type === 'TEXT'),
    getLocalPaintStyles: () => styles.filter(s => s.type === 'PAINT'),
    getLocalEffectStyles: () => styles.filter(s => s.type === 'EFFECT'),
    getLocalGridStyles: () => styles.filter(s => s.type === 'GRID'),
  };
  (globalThis as any).figma = api;
  return { api, variables, variable, keep, source, removed };
}

export const paintNode = () => ({ type: 'RECTANGLE', id: 'node', name: 'Swatch', fills: [solid('source')], boundVariables: { fills: [alias('source')] } });

