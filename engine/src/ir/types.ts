/**
 * Figma IR: a lossless-enough, normalized snapshot of what the engine needs from Figma.
 * Deterministic for a given Figma version: no timestamps inside hashed parts.
 */

export interface IRValue<T> {
  value: T;
  /** Variable id the property is bound to, or null when the value is raw. */
  variableId: string | null;
  /** Resolved variable name when the Variables API (or a matching export) is available. */
  variableName?: string;
}

export interface IRStyle {
  layoutMode?: string;
  width?: number;
  height?: number;
  fills: IRValue<string>[];
  strokes: IRValue<string>[];
  strokeWeight?: IRValue<number>;
  /** Painted area relative to the frame (left, top, width, height), from Figma absoluteRenderBounds. */
  paintBox?: [number, number, number, number];
  /** Dash pattern of the stroke (dash, gap, ...), from Figma strokeDashes. */
  dashes?: number[];
  cornerRadius?: IRValue<number>;
  paddingLeft?: IRValue<number>;
  paddingRight?: IRValue<number>;
  paddingTop?: IRValue<number>;
  paddingBottom?: IRValue<number>;
  itemSpacing?: IRValue<number>;
  strokeAlign?: 'INSIDE' | 'OUTSIDE' | 'CENTER';
  /** Per-side stroke weights when they differ (e.g. a bottom border only). */
  strokeSides?: { top: number; right: number; bottom: number; left: number };
  /** Degrees, clockwise as in CSS. */
  rotation?: number;
  /** Auto-layout sizing of this node inside its parent. */
  sizingH?: 'FIXED' | 'HUG' | 'FILL';
  sizingV?: 'FIXED' | 'HUG' | 'FILL';
  /** Auto-layout size limits: a header at least 40px tall, a field at most 480px wide. */
  minWidth?: number;
  maxWidth?: number;
  minHeight?: number;
  maxHeight?: number;
  /** Auto-layout alignment of this node's children. */
  primaryAlign?: string;
  counterAlign?: string;
  wrap?: boolean;
  clips?: boolean;
  /** Absolutely positioned inside an auto-layout parent. */
  absolute?: boolean;
  /** Figma constraints, when not the default left/top: LEFT_RIGHT, RIGHT, CENTER, SCALE (and TOP_BOTTOM, BOTTOM, CENTER, SCALE). */
  constraints?: { h?: string; v?: string };
  /** Position relative to the parent node (px). */
  x?: number;
  y?: number;
  textAlign?: string;
  opacity?: number;
  /** Drop and inner shadows as CSS box-shadow fragments. */
  shadows?: string[];
  /** TEXT nodes only. */
  text?: { fontFamily?: string; fontSize?: number; fontWeight?: number; lineHeightPx?: number; letterSpacing?: number };
}

export interface IRPart {
  /** Layer path from the variant root, e.g. "Container/Label". Layer names may contain "/", so use parent for structure. */
  path: string;
  /** Path of the parent layer ("" for direct children of the variant root). */
  parent: string;
  /** Layer name. */
  name: string;
  type: string;
  style: IRStyle;
  text?: string;
  /** Main component name for instances (e.g. an icon). */
  instanceOf?: string;
  /** An icon: an "Icon/…" component, or a small square standalone component made only of shapes. */
  icon?: boolean;
  /** Main component node id for instances. */
  instanceComponentId?: string;
  /** The main component's key (the same in every file that uses it as a library component). */
  instanceKey?: string;
  /** The main component lives in another Figma file (a library): the project view resolves it by key. */
  remote?: boolean;
  /** Component properties bound to this layer (names without the #id suffix). */
  refs?: { visible?: string; characters?: string; mainComponent?: string };
  /** Hidden in this variant (an optional part, usually toggled by a boolean property). */
  hidden?: boolean;
  /** First solid fill found inside an instance (e.g. an icon's vector colour). */
  innerColor?: IRValue<string>;
  /** First text inside an instance (e.g. a nested button's label override). */
  innerText?: string;
  /** Hidden only because a layer around it is: it shows whenever that layer does. */
  hiddenByAncestor?: boolean;
  /** Visible text inside the instance, by layer path within it (overrides included). */
  innerTexts?: Record<string, string>;
  /** Boolean and text property values set on this instance (overrides of the main component's defaults). */
  instanceProps?: Record<string, string | boolean>;
  /** Visible icon instances directly inside this instance (e.g. a nested button's leading icon). */
  innerIcons?: { layer: string; name: string; componentId: string }[];
  /** Figma node id (vector shapes: their outline is exported as SVG). */
  nodeId?: string;
  /** Exported outline of a vector shape (set by generate): a data: URI, and whether it has one colour. */
  shape?: { uri: string; mono: boolean };
  /** Instance-swap property values set on this instance: property -> name of the swapped-in component. */
  instanceSwaps?: Record<string, string>;
  /** Figma "exposed nested instance": its properties are part of the containing component's API. */
  exposed?: boolean;
  /** Exposed nested instances inside this instance, with the configuration this instance gives them. */
  exposedInstances?: IRExposedInstance[];
  /** Layers inside this instance that this placement restyles (text size, colour, visibility): path in the component, the Figma fields, the style. */
  inner?: IRInnerOverride[];
}

export interface IRInnerOverride {
  /** Path of the layer inside the placed component, as that component names its own parts. */
  path: string;
  type: string;
  /** Figma's overriddenFields for the layer. */
  fields: string[];
  style: IRStyle;
  hidden?: boolean;
}

/** An exposed nested instance inside a placed instance (Accordion -> item -> Leading Item). */
export interface IRExposedInstance {
  /** Layer path inside the placed instance, built like IRPart.path. */
  path: string;
  name: string;
  componentId: string;
  instanceOf?: string;
  hidden?: boolean;
  /** Boolean and text property values. */
  props?: Record<string, string | boolean>;
  /** Instance-swap values: property -> component name. */
  swaps?: Record<string, string>;
}

export interface IRVariant {
  nodeId: string;
  /** The variant's component key: how other files' instances find it. */
  key?: string;
  name: string;
  values: Record<string, string>;
  style: IRStyle;
  parts: IRPart[];
}

export interface IRProperty {
  /** Name without Figma's #id suffix. */
  name: string;
  rawName: string;
  type: 'VARIANT' | 'BOOLEAN' | 'TEXT' | 'INSTANCE_SWAP';
  default: string | boolean;
  options?: string[];
  /**
   * Not a Figma property: a fixed text layer (this path) that other components change where they place this one,
   * so code makes it a text prop (ds-sync adds it before generating).
   */
  promotedFrom?: string;
  /** A promoted layer whose sample text differs per variant: not set, the prop shows the variant's own text. */
  promotedVaries?: boolean;
  /**
   * A text property Figma binds to no layer, whose default is the text of a layer inside a nested component
   * (InputField's Value/Text and its control's value): code passes it to that component's text prop. part is the
   * nested instance's path, layer the text layer's path inside it, prop the nested component's text property.
   */
  passesTo?: { part: string; layer: string; prop: string };
}

export interface IRDocBlock {
  nodeId: string;
  text: string;
  fontSize?: number;
}

export interface IRDocFrame {
  nodeId: string;
  name: string;
  blocks: IRDocBlock[];
}

export interface IRComponentSet {
  targetId: string;
  nodeId: string;
  name: string;
  key?: string;
  /** The Figma file the set lives in, when a project reads several (figma.files); otherwise the IR's fileKey. */
  fileKey?: string;
  description: string;
  page: string;
  properties: IRProperty[];
  variants: IRVariant[];
  docFrames: IRDocFrame[];
  /** Notes about how the set was found (e.g. matched by name because the pinned id moved). */
  notes: string[];
  /** sha256 of this set's normalized content. */
  hash: string;
}

export interface IRVariable {
  name: string;
  collection: string;
  cssVar?: string;
}

export interface FigmaIR {
  irVersion: 1;
  fileKey: string;
  fileName: string;
  version: string;
  lastModified: string;
  variables: {
    /** rest = Variables REST API; export = repo's exported JSON (names only, ids unresolved); none. */
    source: 'rest' | 'export' | 'none';
    note?: string;
    byId: Record<string, IRVariable>;
    byName: Record<string, IRVariable>;
  };
  components: IRComponentSet[];
  /** The file's local styles (colour, text, effect, grid) seen while reading it, by style node id. Their values are
   * read when the foundations pages are generated. */
  styles?: { id: string; name: string; type: 'FILL' | 'TEXT' | 'EFFECT' | 'GRID'; description?: string }[];
  /** Targets that could not be found in Figma. */
  missing: { targetId: string; reason: string }[];
  /** A project of several Figma files (figma.files): each file and the version read. fileKey and version above are the
   * primary (components) file's. */
  files?: { id: string; role: string; fileKey: string; fileName: string; version: string }[];
}
