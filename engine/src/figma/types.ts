// The subset of the Figma REST API shapes the engine reads.
// Reference: https://developers.figma.com/docs/rest-api/

export interface FigmaColor { r: number; g: number; b: number; a: number }

export interface VariableAlias { type: 'VARIABLE_ALIAS'; id: string }

export interface FigmaPaint {
  type: string; // SOLID | GRADIENT_* | IMAGE ...
  visible?: boolean;
  opacity?: number;
  color?: FigmaColor;
  boundVariables?: { color?: VariableAlias };
  /** Gradients: handle positions (0-1, node space) and colour stops. */
  gradientHandlePositions?: { x: number; y: number }[];
  gradientStops?: { position: number; color: FigmaColor }[];
}

export interface ComponentPropertyDefinition {
  type: 'VARIANT' | 'BOOLEAN' | 'TEXT' | 'INSTANCE_SWAP';
  defaultValue: string | boolean;
  variantOptions?: string[];
  preferredValues?: { type: string; key: string }[];
}

export interface FigmaNode {
  /** Painted area including effects (shadows, outside strokes). */
  absoluteRenderBounds?: { x: number; y: number; width: number; height: number } | null;
  /** Dash and gap lengths of a dashed stroke. */
  strokeDashes?: number[];
  id: string;
  name: string;
  type: string;
  visible?: boolean;
  children?: FigmaNode[];
  description?: string;
  componentPropertyDefinitions?: Record<string, ComponentPropertyDefinition>;
  componentProperties?: Record<string, { type: string; value: string | boolean }>;
  componentId?: string;
  /** An instance inside a component whose properties Figma shows on the component's own panel ("expose nested instance"). */
  isExposedInstance?: boolean;
  /** Instances: the nodes this instance overrides and which fields. */
  overrides?: { id: string; overriddenFields: string[] }[];
  characters?: string;
  style?: { fontFamily?: string; fontStyle?: string; fontSize?: number; fontWeight?: number; lineHeightPx?: number; letterSpacing?: number; textCase?: string; textDecoration?: string; textAlignHorizontal?: string };
  opacity?: number;
  strokeAlign?: 'INSIDE' | 'OUTSIDE' | 'CENTER';
  individualStrokeWeights?: { top: number; right: number; bottom: number; left: number } | null;
  /** Radians. */
  rotation?: number;
  layoutSizingHorizontal?: 'FIXED' | 'HUG' | 'FILL';
  /** Auto-layout size limits (Figma "min/max width/height"). */
  minWidth?: number;
  maxWidth?: number;
  minHeight?: number;
  maxHeight?: number;
  layoutSizingVertical?: 'FIXED' | 'HUG' | 'FILL';
  primaryAxisAlignItems?: 'MIN' | 'CENTER' | 'MAX' | 'SPACE_BETWEEN';
  counterAxisAlignItems?: 'MIN' | 'CENTER' | 'MAX' | 'BASELINE';
  layoutPositioning?: 'AUTO' | 'ABSOLUTE';
  /** How a layer outside auto layout follows its parent's size. */
  constraints?: { horizontal?: string; vertical?: string };
  layoutWrap?: 'NO_WRAP' | 'WRAP';
  clipsContent?: boolean;
  componentPropertyReferences?: { visible?: string; characters?: string; mainComponent?: string };
  effects?: { type: string; visible?: boolean; color?: FigmaColor; offset?: { x: number; y: number }; radius?: number; spread?: number }[];
  fills?: FigmaPaint[];
  strokes?: FigmaPaint[];
  strokeWeight?: number;
  cornerRadius?: number;
  rectangleCornerRadii?: number[];
  layoutMode?: 'NONE' | 'HORIZONTAL' | 'VERTICAL';
  itemSpacing?: number;
  paddingLeft?: number;
  paddingRight?: number;
  paddingTop?: number;
  paddingBottom?: number;
  absoluteBoundingBox?: { x: number; y: number; width: number; height: number } | null;
  /** Node-level bindings: property name -> alias (or array of aliases for paints). */
  boundVariables?: Record<string, VariableAlias | VariableAlias[] | Record<string, VariableAlias>>;
}

/** A Figma style as a response lists it (keyed by the style's node id). */
export interface StyleMeta {
  key?: string;
  name: string;
  styleType: 'FILL' | 'TEXT' | 'EFFECT' | 'GRID';
  remote?: boolean;
  description?: string;
}

export interface FileResponse {
  styles?: Record<string, StyleMeta>;
  name: string;
  version: string;
  lastModified: string;
  document: FigmaNode;
  components?: Record<string, { key: string; name: string; componentSetId?: string; remote?: boolean }>;
  componentSets?: Record<string, { key: string; name: string; description?: string; remote?: boolean }>;
}

export interface NodesResponse {
  name: string;
  version: string;
  lastModified: string;
  nodes: Record<string, {
    document: FigmaNode;
    styles?: Record<string, StyleMeta>;
    components?: Record<string, { key: string; name: string; componentSetId?: string; remote?: boolean }>;
    componentSets?: Record<string, { key: string; name: string; description?: string; remote?: boolean }>;
  } | null>;
}

export interface LocalVariablesResponse {
  meta: {
    variables: Record<string, {
      id: string;
      name: string;
      variableCollectionId: string;
      resolvedType: string;
      codeSyntax?: { WEB?: string };
      valuesByMode: Record<string, unknown>;
    }>;
    variableCollections: Record<string, { id: string; name: string; modes: { modeId: string; name: string }[] }>;
  };
}
