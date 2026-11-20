/**
 * B-06: which document changes can change what a preview counted. Bindings live in these
 * properties, or arrive with new layers and styles; moving, renaming or restyling layers
 * in other ways can't change a reference. Figma reports no event for variable edits, so
 * the window also asks for a fresh list when the pointer comes back to it.
 */
const BINDING_PROPERTIES = new Set<string>([
  'fills', 'strokes', 'effects', 'layoutGrids', 'backgrounds',
  'width', 'height', 'minWidth', 'maxWidth', 'minHeight', 'maxHeight',
  'characters', 'visible', 'opacity',
  'cornerRadius', 'topLeftRadius', 'topRightRadius', 'bottomLeftRadius', 'bottomRightRadius',
  // Figma's own list spells the top stroke weight "stokeTopWeight".
  'strokeWeight', 'stokeTopWeight', 'strokeTopWeight', 'strokeBottomWeight', 'strokeLeftWeight', 'strokeRightWeight',
  'paddingLeft', 'paddingTop', 'paddingRight', 'paddingBottom', 'itemSpacing', 'counterAxisSpacing',
  'fontName', 'fontSize', 'lineHeight', 'letterSpacing', 'paragraphIndent', 'paragraphSpacing', 'styledTextSegments',
  'fillStyleId', 'strokeStyleId', 'backgroundStyleId', 'textStyleId', 'effectStyleId', 'gridStyleId',
  'reactions', 'componentPropertyDefinitions', 'componentPropertyReferences', 'componentProperties', 'type',
]);

export function affectsReferences(change: DocumentChange): boolean {
  if (change.type !== 'PROPERTY_CHANGE') return true;
  return change.properties.some((property) => BINDING_PROPERTIES.has(property));
}
