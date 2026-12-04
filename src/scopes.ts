import type { Issue } from './issues';
import type { VariableReference } from './references';

const FILL_SCOPES = new Set<VariableScope>(['FRAME_FILL', 'SHAPE_FILL', 'TEXT_FILL']);

/** Whether a variable with `scopes` may be used where `needed` applies, as Figma's pickers decide it. */
export function scopeAllows(scopes: readonly VariableScope[], needed: VariableScope): boolean {
  if (scopes.includes('ALL_SCOPES') || scopes.includes(needed)) return true;
  return FILL_SCOPES.has(needed) && scopes.includes('ALL_FILLS');
}

/** Scope names as Figma's variable editor words them. */
export const SCOPE_LABELS: Record<VariableScope, string> = {
  ALL_SCOPES: 'All supported properties',
  TEXT_CONTENT: 'Text content',
  CORNER_RADIUS: 'Corner radius',
  WIDTH_HEIGHT: 'Width and height',
  GAP: 'Gap',
  ALL_FILLS: 'All fills',
  FRAME_FILL: 'Frame fill',
  SHAPE_FILL: 'Shape fill',
  TEXT_FILL: 'Text fill',
  STROKE_COLOR: 'Stroke',
  STROKE_FLOAT: 'Stroke width',
  EFFECT_FLOAT: 'Effects',
  EFFECT_COLOR: 'Effects',
  OPACITY: 'Layer opacity',
  FONT_FAMILY: 'Font family',
  FONT_STYLE: 'Font style',
  FONT_WEIGHT: 'Font weight',
  FONT_SIZE: 'Font size',
  LINE_HEIGHT: 'Line height',
  LETTER_SPACING: 'Letter spacing',
  PARAGRAPH_SPACING: 'Paragraph spacing',
  PARAGRAPH_INDENT: 'Paragraph indent',
};

/**
 * B-07: one issue per source use the keep variable isn't scoped for. Merging would bind the
 * keep variable somewhere its scopes leave it out, so the pair is refused. Collections may
 * differ; only scopes are compared, and only where Figma scopes the use at all.
 */
export function scopeIssues(keep: Pick<Variable, 'name' | 'scopes'>, refs: VariableReference[]): Issue[] {
  const issues: Issue[] = [];
  for (const ref of refs) {
    if (!ref.scope || scopeAllows(keep.scopes, ref.scope)) continue;
    issues.push({
      kind: 'scope',
      location: ref.location,
      detail: `${SCOPE_LABELS[ref.scope]} isn’t one of ${keep.name}’s scopes`,
      nodeId: ref.nodeId,
      sourceId: ref.id,
    });
  }
  return issues;
}
