export interface BoundVariables {
  [field: string]: VariableAlias | VariableAlias[];
}

export interface VariableAlias {
  type: "VARIABLE_ALIAS";
  id: string;
}

export interface PaintWithBoundVariables {
  boundVariables?: {
    color?: VariableAlias;
    opacity?: VariableAlias;
    gradientStops?: Array<{
      color?: VariableAlias;
      position?: VariableAlias;
    }>;
  };
}

export interface EffectWithBoundVariables {
  boundVariables?: {
    [field: string]: VariableAlias;
  };
}

export interface LayoutGridWithBoundVariables {
  boundVariables?: {
    [field: string]: VariableAlias;
  };
}

export function hasBoundVariables(node: SceneNode): node is SceneNode & { boundVariables: BoundVariables } {
  return "boundVariables" in node && node.boundVariables !== undefined && node.boundVariables !== null;
}

export function hasLayoutGrids(node: SceneNode): node is FrameNode | ComponentNode | InstanceNode {
  return "layoutGrids" in node;
}

export function hasFills(node: SceneNode): node is SceneNode & MinimalFillsMixin {
  return "fills" in node;
}

export function hasStrokes(node: SceneNode): node is SceneNode & MinimalStrokesMixin {
  return "strokes" in node;
}

export function hasEffects(node: SceneNode): node is SceneNode & BlendMixin {
  return "effects" in node;
}

export function isBoundVariableAlias(value: unknown): value is VariableAlias {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof (value as any).id === "string"
  );
}

export function isPaintWithBoundVariables(paint: Paint | undefined | null): paint is Paint & PaintWithBoundVariables {
  return typeof paint === "object" && paint !== null && "boundVariables" in paint && paint.boundVariables !== undefined;
}

export function isEffectWithBoundVariables(effect: Effect | undefined | null): effect is Effect & EffectWithBoundVariables {
  return typeof effect === "object" && effect !== null && "boundVariables" in effect && effect.boundVariables !== undefined;
}

export function isLayoutGridWithBoundVariables(grid: LayoutGrid | undefined | null): grid is LayoutGrid & LayoutGridWithBoundVariables {
  return typeof grid === "object" && grid !== null && "boundVariables" in grid && grid.boundVariables !== undefined;
}
