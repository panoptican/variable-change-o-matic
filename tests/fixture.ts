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
      resolveForConsumer() { return { value: Object.values(this.valuesByMode)[0], resolvedType: this.resolvedType }; },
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
    loadedFonts: [] as string[],
    missingFonts: new Set<string>(),
    availableFonts: [{ family: 'Inter', style: 'Regular' }, { family: 'Inter', style: 'Bold' }, { family: 'Roboto', style: 'Regular' }],
    fontLists: 0,
    async listAvailableFontsAsync() { this.fontLists++; return this.availableFonts.map(fontName => ({ fontName })); },
    async loadFontAsync(font: { family: string; style: string }) {
      const key = `${font.family} ${font.style}`;
      if (this.missingFonts.has(key)) throw new Error(`The font "${key}" could not be loaded`);
      this.loadedFonts.push(key);
    },
    root: { children: [{ children: nodes, async loadAsync() {} }], pluginData: {} as Record<string, string>,
      setPluginData(key: string, value: string) { this.pluginData[key] = value; },
      getPluginData(key: string) { return this.pluginData[key] ?? ''; } },
    async loadAllPagesAsync() {},
    async getNodeByIdAsync(id: string) {
      const stack = [...this.root.children.flatMap((page: any) => page.children ?? [])];
      while (stack.length) {
        const node = stack.pop();
        if (node?.id === id) return node;
        if (node?.children) stack.push(...node.children);
      }
      return null;
    },
    clientStorage: { values: {} as Record<string, unknown>,
      async getAsync(key: string) { return this.values[key]; },
      async setAsync(key: string, value: unknown) { this.values[key] = value; } },
    versions: [] as string[],
    async saveVersionHistoryAsync(title: string) { this.versions.push(title); return { id: String(this.versions.length) }; },
    variables: {
      getVariableByIdAsync: async (id: string) => variables.get(id) ?? null,
      getLocalVariablesAsync: async () => [...variables.values()],
      getLocalVariableCollectionsAsync: async (): Promise<any[]> => [],
      setBoundVariableForPaint: (paint: any, field: string, value: any) => ({ ...paint, boundVariables: { ...paint.boundVariables, [field]: alias(value.id) } }),
      setBoundVariableForEffect: (effect: any, field: string, value: any) => ({ ...effect, boundVariables: { ...effect.boundVariables, [field]: alias(value.id) } }),
      setBoundVariableForLayoutGrid: (grid: any, field: string, value: any) => ({ ...grid, boundVariables: { ...grid.boundVariables, [field]: alias(value.id) } }),
    },
    getLocalTextStylesAsync: async () => styles.filter(s => s.type === 'TEXT'),
    getLocalPaintStylesAsync: async () => styles.filter(s => s.type === 'PAINT'),
    getLocalEffectStylesAsync: async () => styles.filter(s => s.type === 'EFFECT'),
    getLocalGridStylesAsync: async () => styles.filter(s => s.type === 'GRID'),
  };
  (globalThis as any).figma = api;
  return { api, variables, variable, keep, source, removed };
}

export const paintNode = () => ({ type: 'RECTANGLE', id: 'node', name: 'Swatch', fills: [solid('source')], boundVariables: { fills: [alias('source')] } });


/**
 * A text layer whose typography fields are bound per range, as Figma reports them: the
 * summary lists each variable used, and the range getter answers for any span. `ranges`
 * splits the text; each range binds the field to a variable ID or to nothing.
 */
export function textNode(id: string, field: string, ranges: { length: number; variable?: string }[], extra: Record<string, unknown> = {}) {
  const api = () => (globalThis as any).figma;
  const node: any = {
    id, name: `Text ${id}`, type: 'TEXT', hasMissingFont: false, ranges,
    fonts: [{ family: 'Inter', style: 'Regular' }],
    get characters() { return 'x'.repeat(this.ranges.reduce((n: number, r: any) => n + r.length, 0)); },
    get boundVariables() {
      const used = [...new Set(this.ranges.filter((r: any) => r.variable).map((r: any) => r.variable))];
      return used.length ? { [field]: used.map(v => alias(v as string)) } : {};
    },
    getRangeBoundVariable(start: number, end: number, f: string) {
      if (f !== field) return null;
      const seen = new Set<string | undefined>();
      let at = 0;
      for (const range of this.ranges) {
        if (at < end && at + range.length > start) seen.add(range.variable);
        at += range.length;
      }
      if (seen.size !== 1) return api().mixed;
      const [only] = [...seen];
      return only ? alias(only) : null;
    },
    setRangeBoundVariable(start: number, end: number, f: string, variable: any) {
      if (f !== field) throw new Error('wrong field');
      const loaded = api().loadedFonts as string[];
      if (!this.fonts.every((font: any) => loaded.includes(`${font.family} ${font.style}`))) throw new Error('unloaded font');
      if (start !== 0 || end !== this.characters.length) throw new Error('partial range rewrite');
      this.ranges = [{ length: end, variable: variable.id }];
    },
    getRangeAllFontNames() { return this.fonts; },
    ...extra,
  };
  return node;
}
