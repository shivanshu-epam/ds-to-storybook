// ds-sync Figma plugin. Runs inside Figma: no API rate limits, every plan.
//
// Changes (default tab): scans this file's component sets and variable collections, compares them with the last sync
// (from the ds-sync app on this computer when paired, else the copy saved in this file), and lets the designer approve
// or reject each change. Approved changes are sent to the app (or saved as a .zip); only those reach code.
// Export: "Export for ds-sync" writes figma-export.zip: the file as the Figma REST API would return it (one JSON file
// per page), its components, styles and variables (REST shapes), and renders (SVG of icons and shapes, PNG of every
// variant). ds-sync reads it instead of the REST API. "Export variables only" writes the older figma-variables.json.
// Connection: pairs the plugin with the ds-sync app (a short code from the app); the pairing is stored in this file
// (shared plugin data: project id and name) and the token on this computer (clientStorage).

const PLUGIN_VERSION = '0.5.0';
const FORMAT = 'ds-sync/figma-export@1';
const FORMAT_2 = 'ds-sync/figma-export@2';
const SHAPES = new Set(['VECTOR', 'BOOLEAN_OPERATION', 'ELLIPSE', 'LINE', 'STAR', 'REGULAR_POLYGON', 'POLYGON']);
const NS = 'dssync';

figma.showUI(__html__, { width: 440, height: 660, themeColors: true });

let cancelled = false;
/** What each set scanned last looks like as readable values (for "before → now"), by node id. */
let summaries = {};
figma.ui.onmessage = async (msg) => {
  if (msg.type === 'cancel') { cancelled = true; return; }
  try {
    if (msg.type === 'export') { cancelled = false; await exportFile(msg.options || {}); }
    else if (msg.type === 'variables') figma.ui.postMessage({ type: 'variables', json: await variablesJson() });
    else if (msg.type === 'scan') { cancelled = false; await scan(msg.options || {}); }
    else if (msg.type === 'select') await select(msg.id);
    else if (msg.type === 'summary') figma.ui.postMessage({ type: 'summary', id: msg.id, summary: summaries[msg.id] || null });
    else if (msg.type === 'pair') await pair(msg.binding, msg.token, msg.port);
    else if (msg.type === 'app-port') await savePort(msg.projectId, msg.port);
    else if (msg.type === 'unpair') await unpair();
    else if (msg.type === 'find-components') await findComponents(msg.options || {});
    else if (msg.type === 'make-components') await makeComponents(msg.options || {});
    else if (msg.type === 'go-page') { const p = await figma.getNodeByIdAsync(msg.id); if (p && p.type === 'PAGE') await figma.setCurrentPageAsync(p); }
    else if (msg.type === 'cache-baseline') saveBaseline(msg.baseline);
    else if (msg.type === 'save-review') await figma.clientStorage.setAsync(`review:${msg.key}`, msg.review);
    else if (msg.type === 'notify') figma.notify(String(msg.text).slice(0, 200));
    else if (msg.type === 'close') figma.closePlugin();
  } catch (err) {
    figma.ui.postMessage({ type: 'error', message: String(err && err.message ? err.message : err), during: msg.type });
  }
};

// ---------------------------------------------------------------------------------------------
// Pairing and what is stored in the file (shared plugin data: readable by teammates, at most 100 kB per entry).

const readShared = (key) => { try { return figma.root.getSharedPluginData(NS, key) || ''; } catch (e) { return ''; } };
const writeShared = (key, value) => figma.root.setSharedPluginData(NS, key, value);

function binding() {
  try { const b = JSON.parse(readShared('binding') || 'null'); return b && b.projectId ? b : null; } catch (e) { return null; }
}

/** The baseline the app sent last, saved in the file in chunks (for offline scans). */
function cachedBaseline() {
  const n = Number(readShared('baseline.count') || 0);
  if (!n) return null;
  let text = '';
  for (let i = 0; i < n; i++) text += readShared(`baseline.${i}`);
  try { return JSON.parse(text); } catch (e) { return null; }
}

function saveBaseline(b) {
  const text = JSON.stringify(b);
  const size = 90000;
  const old = Number(readShared('baseline.count') || 0);
  const n = Math.ceil(text.length / size);
  for (let i = 0; i < n; i++) writeShared(`baseline.${i}`, text.slice(i * size, (i + 1) * size));
  for (let i = n; i < old; i++) writeShared(`baseline.${i}`, '');
  writeShared('baseline.count', String(n));
}

async function tokens() { return (await figma.clientStorage.getAsync('tokens')) || {}; }

// The app's port on this computer, per project (the app takes the first free port from 4600).
async function ports() { return (await figma.clientStorage.getAsync('ports')) || {}; }
async function savePort(projectId, port) {
  if (!projectId || !Number.isInteger(port)) return;
  const p = await ports();
  p[projectId] = port;
  await figma.clientStorage.setAsync('ports', p);
}

async function pair(b, token, port) {
  writeShared('binding', JSON.stringify({ projectId: b.projectId, projectName: b.projectName, pairedAt: new Date().toISOString() }));
  const t = await tokens();
  t[b.projectId] = token;
  await figma.clientStorage.setAsync('tokens', t);
  await savePort(b.projectId, port);
  await ready();
}

async function unpair() {
  const b = binding();
  if (b) { const t = await tokens(); delete t[b.projectId]; await figma.clientStorage.setAsync('tokens', t); }
  writeShared('binding', '');
  await ready();
}

/** Everything the UI needs to start: the file, its pairing, this computer's token, saved reviews and baseline. */
async function ready() {
  const b = binding();
  const t = await tokens();
  const p = await ports();
  const key = b ? b.projectId : `file:${figma.fileKey || figma.root.name}`;
  const user = figma.currentUser ? figma.currentUser.name : null;
  figma.ui.postMessage({
    type: 'ready', plugin: PLUGIN_VERSION, fileName: figma.root.name, fileKey: figma.fileKey || '', user,
    pages: figma.root.children.map((p) => ({ id: p.id, name: p.name })),
    binding: b, token: b ? t[b.projectId] || null : null, port: b ? p[b.projectId] || null : null, reviewKey: key,
    review: (await figma.clientStorage.getAsync(`review:${key}`)) || {}, baseline: cachedBaseline(),
  });
}
ready();

async function select(id) {
  const node = await figma.getNodeByIdAsync(id);
  if (!node) { figma.notify('This layer is no longer in the file.'); return; }
  let page = node;
  while (page && page.type !== 'PAGE') page = page.parent;
  if (page && page !== figma.currentPage) await figma.setCurrentPageAsync(page);
  figma.currentPage.selection = [node];
  figma.viewport.scrollAndZoomIntoView([node]);
}

// ---------------------------------------------------------------------------------------------
// REST-shaped serialisation. Defaults the REST API omits are omitted here too.

const round = (n) => Math.round(n * 1000) / 1000;
const box = (b) => (b ? { x: round(b.x), y: round(b.y), width: round(b.width), height: round(b.height) } : null);
const alias = (a) => (a && a.type === 'VARIABLE_ALIAS' ? { type: 'VARIABLE_ALIAS', id: a.id } : undefined);
const mixed = (v) => v === figma.mixed;

/** Affine inverse of a 2x3 transform. */
function invert(t) {
  const [[a, b, c], [d, e, f]] = t;
  const det = a * e - b * d;
  return [[e / det, -b / det, (b * f - c * e) / det], [-d / det, a / det, (c * d - a * f) / det]];
}
const apply = (t, x, y) => ({ x: round(t[0][0] * x + t[0][1] * y + t[0][2]), y: round(t[1][0] * x + t[1][1] * y + t[1][2]) });

function paint(p) {
  const out = { type: p.type };
  if (p.visible === false) out.visible = false;
  if (p.opacity !== undefined && p.opacity < 1) out.opacity = round(p.opacity);
  if (p.blendMode && p.blendMode !== 'NORMAL' && p.blendMode !== 'PASS_THROUGH') out.blendMode = p.blendMode;
  if (p.type === 'SOLID') {
    out.color = { r: p.color.r, g: p.color.g, b: p.color.b, a: 1 };
    const c = p.boundVariables && alias(p.boundVariables.color);
    if (c) out.boundVariables = { color: c };
  } else if (p.type.startsWith('GRADIENT_')) {
    // REST gives handle positions; the plugin gives the transform from node space to gradient space.
    const inv = invert(p.gradientTransform);
    out.gradientHandlePositions = [apply(inv, 0, 0.5), apply(inv, 1, 0.5), apply(inv, 0, 1)];
    out.gradientStops = p.gradientStops.map((s) => ({ position: round(s.position), color: { r: s.color.r, g: s.color.g, b: s.color.b, a: s.color.a } }));
  } else if (p.type === 'IMAGE') {
    out.scaleMode = p.scaleMode;
  }
  return out;
}

function effect(e) {
  const out = { type: e.type };
  if (e.visible === false) out.visible = false;
  if (e.color) out.color = { r: e.color.r, g: e.color.g, b: e.color.b, a: e.color.a };
  if (e.offset) out.offset = { x: e.offset.x, y: e.offset.y };
  if (e.radius !== undefined) out.radius = e.radius;
  if (e.spread !== undefined) out.spread = e.spread;
  return out;
}

const H = { MIN: 'LEFT', MAX: 'RIGHT', CENTER: 'CENTER', STRETCH: 'LEFT_RIGHT', SCALE: 'SCALE' };
const V = { MIN: 'TOP', MAX: 'BOTTOM', CENTER: 'CENTER', STRETCH: 'TOP_BOTTOM', SCALE: 'SCALE' };

function boundVariables(node) {
  const bv = node.boundVariables;
  if (!bv) return undefined;
  const out = {};
  for (const [k, v] of Object.entries(bv)) {
    if (Array.isArray(v)) out[k] = v.map(alias).filter(Boolean);
    else if (v && v.type === 'VARIABLE_ALIAS') out[k] = alias(v);
    else if (v && typeof v === 'object') { const o = {}; for (const [kk, vv] of Object.entries(v)) { const a = alias(vv); if (a) o[kk] = a; } out[k] = o; }
  }
  return Object.keys(out).length ? out : undefined;
}

/** REST "style" of a text node: the first styled segment (mixed text reports its first run). */
function textStyle(node) {
  const [seg] = node.getStyledTextSegments(['fontName', 'fontSize', 'fontWeight', 'letterSpacing', 'lineHeight', 'textCase', 'textDecoration', 'fills']);
  if (!seg) return { style: {}, fills: [] };
  const size = seg.fontSize;
  const style = { fontFamily: seg.fontName.family, fontStyle: seg.fontName.style, fontWeight: seg.fontWeight, fontSize: size, textAlignHorizontal: node.textAlignHorizontal };
  const lh = seg.lineHeight;
  if (lh.unit === 'PIXELS') style.lineHeightPx = round(lh.value);
  else if (lh.unit === 'PERCENT') style.lineHeightPx = round((size * lh.value) / 100);
  else {
    // AUTO: the font's own line height. One line of text is the node's height.
    const lines = Math.max(1, Math.round(node.height / (size * 1.2)));
    style.lineHeightPx = round(node.height / lines);
  }
  const ls = seg.letterSpacing;
  if (ls.value) style.letterSpacing = round(ls.unit === 'PERCENT' ? (size * ls.value) / 100 : ls.value);
  if (seg.textCase && seg.textCase !== 'ORIGINAL') style.textCase = seg.textCase;
  if (seg.textDecoration && seg.textDecoration !== 'NONE') style.textDecoration = seg.textDecoration;
  return { style, fills: seg.fills };
}

/** Collected while serialising: the REST "components" and "componentSets" maps, what to render, and layers Figma
 * could not read (a broken component set, for example). Those are noted and skipped, never fatal. */
const ctx = { components: {}, componentSets: {}, svg: new Set(), png: new Set(), warnings: [], layers: 0, page: '' };

/** Figma runs plugins on its main thread: give it back regularly so the app stays responsive. */
async function breathe() {
  ctx.layers++;
  if (ctx.layers % 150 === 0) await new Promise((r) => setTimeout(r, 0));
  if (ctx.layers % 2000 === 0) figma.ui.postMessage({ type: 'progress', text: `${ctx.page}: ${ctx.layers.toLocaleString()} layers read` });
  if (cancelled) throw new Error('Export cancelled.');
}

/** Reads one property; a Figma error (a broken set, an unloaded font) becomes a warning instead of stopping. */
function safely(node, what, read) {
  try { return read(); } catch (e) {
    if (ctx.warnings.length < 500) ctx.warnings.push({ id: node.id, name: node.name, what, error: String(e && e.message ? e.message : e) });
    return undefined;
  }
}

function noteComponent(c) {
  if (!c || ctx.components[c.id]) return;
  const set = c.parent && c.parent.type === 'COMPONENT_SET' ? c.parent : null;
  // remote: a library component from another file. ds-sync finds it there by its key (figma.files in the config).
  ctx.components[c.id] = Object.assign({ key: c.key, name: c.name }, c.remote ? { remote: true } : {}, set ? { componentSetId: set.id } : {}, c.description ? { description: c.description } : {});
  if (set && !ctx.componentSets[set.id]) ctx.componentSets[set.id] = Object.assign({ key: set.key, name: set.name }, set.remote ? { remote: true } : {}, set.description ? { description: set.description } : {});
  // Icons (small, square, or named icon/...): ds-sync renders them as SVG.
  const b = c.absoluteBoundingBox;
  if (/^icons?\//i.test(c.name) || (b && b.width <= 48 && b.height <= 48 && Math.abs(b.width - b.height) <= 1)) ctx.svg.add(c.id);
}

async function serialize(node, inComponent) {
  await breathe();
  const out = { id: node.id, name: node.name, type: node.type };
  safely(node, 'properties', () => readProperties(node, out, inComponent));
  if (node.type === 'INSTANCE') {
    const main = await node.getMainComponentAsync().catch(() => null);
    if (main) { out.componentId = main.id; safely(main, 'component', () => noteComponent(main)); }
    safely(node, 'componentProperties', () => {
      const props = {};
      for (const [k, v] of Object.entries(node.componentProperties || {})) props[k] = { type: v.type, value: v.value };
      out.componentProperties = props;
    });
    safely(node, 'overrides', () => { if (node.overrides && node.overrides.length) out.overrides = node.overrides.map((o) => ({ id: o.id, overriddenFields: o.overriddenFields.slice() })); });
  }
  // ds-sync reads inside instances only within components (labels, icons, exposed properties). Elsewhere (doc pages,
  // example screens) an instance is kept without its contents: most of a large file, and none of it is used.
  const shallow = node.type === 'INSTANCE' && !inComponent;
  if ('children' in node && !shallow) {
    const inside = inComponent || node.type === 'COMPONENT' || node.type === 'COMPONENT_SET';
    out.children = [];
    for (const c of node.children) out.children.push(await serialize(c, inside));
  }
  return out;
}

/** Everything but children and instance links, synchronously, into out. */
function readProperties(node, out, inComponent) {
  if (node.visible === false) out.visible = false;
  if ('absoluteBoundingBox' in node) out.absoluteBoundingBox = box(node.absoluteBoundingBox);
  if ('absoluteRenderBounds' in node) out.absoluteRenderBounds = box(node.absoluteRenderBounds);
  if ('opacity' in node && node.opacity < 1) out.opacity = round(node.opacity);
  if ('rotation' in node && node.rotation) out.rotation = round((node.rotation * Math.PI) / 180);
  if ('description' in node && node.description && (node.type === 'COMPONENT' || node.type === 'COMPONENT_SET')) out.description = node.description;

  // Paints, strokes, effects
  if (node.type === 'TEXT') {
    const t = safely(node, 'text style', () => textStyle(node)) || { style: {}, fills: [] };
    out.characters = node.characters;
    out.style = t.style;
    out.fills = (t.fills || []).map(paint);
  } else if ('fills' in node && !mixed(node.fills)) out.fills = node.fills.map(paint);
  if ('strokes' in node) out.strokes = node.strokes.map(paint);
  if ('strokeWeight' in node) {
    if (!mixed(node.strokeWeight)) out.strokeWeight = node.strokeWeight;
    else if ('strokeTopWeight' in node) {
      out.strokeWeight = Math.max(node.strokeTopWeight, node.strokeRightWeight, node.strokeBottomWeight, node.strokeLeftWeight);
      out.individualStrokeWeights = { top: node.strokeTopWeight, right: node.strokeRightWeight, bottom: node.strokeBottomWeight, left: node.strokeLeftWeight };
    }
  }
  if ('strokeAlign' in node) out.strokeAlign = node.strokeAlign;
  if ('dashPattern' in node && node.dashPattern.length) out.strokeDashes = node.dashPattern.slice();
  if ('effects' in node && node.effects.length) out.effects = node.effects.map(effect);
  if ('cornerRadius' in node) {
    if (!mixed(node.cornerRadius)) { if (node.cornerRadius) out.cornerRadius = node.cornerRadius; }
    else if ('topLeftRadius' in node) out.rectangleCornerRadii = [node.topLeftRadius, node.topRightRadius, node.bottomRightRadius, node.bottomLeftRadius];
  }

  // Layout
  if ('layoutMode' in node && node.layoutMode !== 'NONE') {
    out.layoutMode = node.layoutMode;
    out.itemSpacing = node.itemSpacing;
    out.paddingLeft = node.paddingLeft; out.paddingRight = node.paddingRight; out.paddingTop = node.paddingTop; out.paddingBottom = node.paddingBottom;
    out.primaryAxisAlignItems = node.primaryAxisAlignItems;
    out.counterAxisAlignItems = node.counterAxisAlignItems;
    if (node.layoutWrap === 'WRAP') out.layoutWrap = 'WRAP';
  }
  if ('layoutSizingHorizontal' in node) { try { out.layoutSizingHorizontal = node.layoutSizingHorizontal; out.layoutSizingVertical = node.layoutSizingVertical; } catch (e) { /* not in auto layout */ } }
  // Auto-layout size limits (a description at most 140px wide), often bound to a variable.
  for (const k of ['minWidth', 'maxWidth', 'minHeight', 'maxHeight']) { try { if (k in node && typeof node[k] === 'number' && node[k] > 0) out[k] = node[k]; } catch (e) { /* not in auto layout */ } }
  if ('layoutPositioning' in node && node.layoutPositioning === 'ABSOLUTE') out.layoutPositioning = 'ABSOLUTE';
  if ('constraints' in node && node.constraints) out.constraints = { horizontal: H[node.constraints.horizontal] || node.constraints.horizontal, vertical: V[node.constraints.vertical] || node.constraints.vertical };
  if ('clipsContent' in node && node.clipsContent) out.clipsContent = true;

  // Components
  if (node.type === 'COMPONENT_SET' || (node.type === 'COMPONENT' && !(node.parent && node.parent.type === 'COMPONENT_SET'))) {
    try { out.componentPropertyDefinitions = node.componentPropertyDefinitions; } catch (e) { /* broken set */ }
  }
  if (node.type === 'COMPONENT') { noteComponent(node); ctx.png.add(node.id); }
  if ('componentPropertyReferences' in node && node.componentPropertyReferences) out.componentPropertyReferences = node.componentPropertyReferences;
  if (node.type === 'INSTANCE' && node.isExposedInstance) out.isExposedInstance = true;
  if (inComponent && SHAPES.has(node.type)) ctx.svg.add(node.id);

  // Styles and variables
  const styles = {};
  for (const [field, key] of [['fillStyleId', 'fill'], ['strokeStyleId', 'stroke'], ['effectStyleId', 'effect'], ['textStyleId', 'text'], ['gridStyleId', 'grid']]) {
    if (field in node && node[field] && !mixed(node[field])) styles[key] = node[field];
  }
  if (Object.keys(styles).length) out.styles = styles;
  const bv = boundVariables(node);
  if (bv) out.boundVariables = bv;
}

// ---------------------------------------------------------------------------------------------
// Styles and variables

async function stylesAndNodes() {
  const styles = {};
  const nodes = {};
  const add = (s, type, node) => { styles[s.id] = Object.assign({ key: s.key, name: s.name, styleType: type, remote: false }, s.description ? { description: s.description } : {}); nodes[s.id] = Object.assign({ id: s.id, name: s.name }, node); };
  for (const s of await figma.getLocalPaintStylesAsync()) add(s, 'FILL', { type: 'RECTANGLE', fills: s.paints.map(paint) });
  for (const s of await figma.getLocalTextStylesAsync()) {
    const lh = s.lineHeight;
    const style = { fontFamily: s.fontName.family, fontStyle: s.fontName.style, fontSize: s.fontSize };
    if (lh.unit === 'PIXELS') style.lineHeightPx = lh.value;
    else if (lh.unit === 'PERCENT') style.lineHeightPx = round((s.fontSize * lh.value) / 100);
    if (s.letterSpacing.value) style.letterSpacing = round(s.letterSpacing.unit === 'PERCENT' ? (s.fontSize * s.letterSpacing.value) / 100 : s.letterSpacing.value);
    const weight = /thin|hairline/i.test(s.fontName.style) ? 100 : /extra ?light|ultra ?light/i.test(s.fontName.style) ? 200 : /light/i.test(s.fontName.style) ? 300 : /semi ?bold|demi ?bold/i.test(s.fontName.style) ? 600 : /extra ?bold|ultra ?bold/i.test(s.fontName.style) ? 800 : /bold/i.test(s.fontName.style) ? 700 : /black|heavy/i.test(s.fontName.style) ? 900 : /medium/i.test(s.fontName.style) ? 500 : 400;
    style.fontWeight = weight;
    add(s, 'TEXT', { type: 'TEXT', style });
  }
  for (const s of await figma.getLocalEffectStylesAsync()) add(s, 'EFFECT', { type: 'RECTANGLE', effects: s.effects.map(effect) });
  return { styles, nodes };
}

/** The Variables REST API response (GET /v1/files/:key/variables/local). */
async function variablesRest() {
  const collections = await figma.variables.getLocalVariableCollectionsAsync();
  const variables = await figma.variables.getLocalVariablesAsync();
  const meta = { variables: {}, variableCollections: {} };
  for (const c of collections) meta.variableCollections[c.id] = { id: c.id, name: c.name, modes: c.modes.map((m) => ({ modeId: m.modeId, name: m.name })), defaultModeId: c.defaultModeId, variableIds: c.variableIds.slice() };
  const add = (v) => {
    const valuesByMode = {};
    for (const [mode, val] of Object.entries(v.valuesByMode)) valuesByMode[mode] = val && typeof val === 'object' && val.type === 'VARIABLE_ALIAS' ? { type: 'VARIABLE_ALIAS', id: val.id } : val;
    meta.variables[v.id] = { id: v.id, name: v.name, variableCollectionId: v.variableCollectionId, resolvedType: v.resolvedType, codeSyntax: Object.assign({}, v.codeSyntax), valuesByMode, scopes: (v.scopes || []).slice(), remote: Boolean(v.remote) };
  };
  for (const v of variables) add(v);
  // Aliases can point to variables the local list leaves out (from a library, or hidden): follow them, so every alias
  // resolves. A target Figma no longer has stays missing; ds-sync then keeps the layer's own value.
  const pending = Object.values(meta.variables).flatMap((v) => Object.values(v.valuesByMode)).filter((x) => x && x.type === 'VARIABLE_ALIAS').map((x) => x.id);
  const tried = new Set();
  while (pending.length) {
    const id = pending.pop();
    if (meta.variables[id] || tried.has(id)) continue;
    tried.add(id);
    const v = await figma.variables.getVariableByIdAsync(id).catch(() => null);
    if (!v) continue;
    add(v);
    if (!meta.variableCollections[v.variableCollectionId]) {
      const c = await figma.variables.getVariableCollectionByIdAsync(v.variableCollectionId).catch(() => null);
      if (c) meta.variableCollections[c.id] = { id: c.id, name: c.name, modes: c.modes.map((m) => ({ modeId: m.modeId, name: m.name })), defaultModeId: c.defaultModeId, variableIds: (c.variableIds || []).slice(), remote: Boolean(c.remote) };
    }
    for (const val of Object.values(v.valuesByMode)) if (val && val.type === 'VARIABLE_ALIAS') pending.push(val.id);
  }
  return { status: 200, error: false, meta };
}

// ---------------------------------------------------------------------------------------------
// <fingerprint> The same algorithm as engine/src/studio/fingerprint.ts (a test runs both on the same nodes).

const FP_VERSION = 1;

function fpHash(str) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

function fpCanon(v) {
  if (v === null || v === undefined || typeof v !== 'object') { const t = JSON.stringify(v); return t === undefined ? 'null' : t; }
  if (Array.isArray(v)) return '[' + v.map((x) => (x === undefined ? 'null' : fpCanon(x))).join(',') + ']';
  return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + fpCanon(v[k])).join(',') + '}';
}

const fpRound = (n) => Math.round(n * 100) / 100;
const LOOK_SKIP = new Set(['id', 'name', 'characters', 'description', 'componentPropertyDefinitions']);

function fpLook(node, ox, oy) {
  const out = {};
  for (const k of Object.keys(node)) {
    if (LOOK_SKIP.has(k)) continue;
    const v = node[k];
    if (k === 'children' && Array.isArray(v)) out.children = v.map((c) => fpLook(c, ox, oy));
    else if ((k === 'absoluteBoundingBox' || k === 'absoluteRenderBounds') && v && typeof v === 'object') out[k] = { x: fpRound(v.x - ox), y: fpRound(v.y - oy), width: v.width, height: v.height };
    else out[k] = v;
  }
  return out;
}

function fpTexts(node, out) {
  if (typeof node.characters === 'string') out.push(node.characters);
  if (node.children) for (const c of node.children) fpTexts(c, out);
  return out;
}

function fingerprintSet(node) {
  const box = node.absoluteBoundingBox || { x: 0, y: 0 };
  const variants = node.type === 'COMPONENT_SET' && node.children ? node.children.filter((c) => c.type === 'COMPONENT').map((c) => c.name).sort() : [];
  const parts = {
    api: fpHash(fpCanon(node.componentPropertyDefinitions === undefined ? null : node.componentPropertyDefinitions)),
    variants: fpHash(fpCanon(variants)),
    look: fpHash(fpCanon(fpLook(node, box.x, box.y))),
    content: fpHash(fpCanon(fpTexts(node, []))),
    docs: fpHash(fpCanon(node.description === undefined ? '' : node.description)),
  };
  return { v: FP_VERSION, hash: fpHash(parts.api + parts.variants + parts.look + parts.content + parts.docs), parts };
}

function fingerprintCollection(meta, collectionId) {
  const c = meta.variableCollections[collectionId];
  const vars = Object.values(meta.variables)
    .filter((v) => v.variableCollectionId === collectionId)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((v) => ({ id: v.id, name: v.name, type: v.resolvedType, values: v.valuesByMode, codeSyntax: v.codeSyntax, scopes: v.scopes }));
  const head = c ? { name: c.name, modes: c.modes } : null;
  const parts = { head: fpHash(fpCanon(head)), values: fpHash(fpCanon(vars)) };
  return { v: FP_VERSION, hash: fpHash(parts.head + parts.values), parts };
}

function iconLike(node) {
  const b = node.absoluteBoundingBox;
  return /^icons?\//i.test(node.name) || (!!b && b.width <= 48 && b.height <= 48 && Math.abs(b.width - b.height) <= 1);
}
// ---- What a set looks like, as readable values: what the plugin shows as "before → now" for a changed set. -----------
// The plugin has the same function (between the <fingerprint> markers); a test runs both on the same nodes.
function sumHex(c, opacity) {
    const h = '#' + [c.r, c.g, c.b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
    const a = (c.a === undefined ? 1 : c.a) * (opacity === undefined ? 1 : opacity);
    return a < 1 ? `${h} ${Math.round(a * 100)}%` : h;
}
function sumPaint(paints) {
    if (!Array.isArray(paints))
        return undefined;
    const p = paints.find((x) => x && x.visible !== false);
    if (!p)
        return undefined;
    if (p.type === 'SOLID' && p.color)
        return sumHex(p.color, p.opacity);
    if (p.type === 'IMAGE')
        return 'image';
    return String(p.type).toLowerCase().replace(/_/g, ' ');
}
const sumN = (n) => (typeof n === 'number' ? String(Math.round(n * 100) / 100) : undefined);
/** One layer's readable values. */
function sumLayer(n) {
    const o = {};
    if (n.visible === false) {
        o.visible = 'hidden';
        return o;
    }
    const b = n.absoluteBoundingBox;
    if (b)
        o.size = `${sumN(b.width)} × ${sumN(b.height)}`;
    const fill = sumPaint(n.fills);
    if (fill)
        o.fill = fill;
    const stroke = sumPaint(n.strokes);
    if (stroke && typeof n.strokeWeight === 'number' && n.strokeWeight > 0)
        o.stroke = `${stroke}, ${sumN(n.strokeWeight)} px`;
    if (Array.isArray(n.rectangleCornerRadii))
        o.radius = n.rectangleCornerRadii.map(sumN).join(' ');
    else if (typeof n.cornerRadius === 'number' && n.cornerRadius)
        o.radius = sumN(n.cornerRadius);
    if (n.layoutMode && n.layoutMode !== 'NONE') {
        o.layout = String(n.layoutMode).toLowerCase();
        o.padding = [n.paddingTop, n.paddingRight, n.paddingBottom, n.paddingLeft].map((x) => sumN(x) || '0').join(' ');
        if (typeof n.itemSpacing === 'number')
            o.gap = sumN(n.itemSpacing);
    }
    if (typeof n.opacity === 'number' && n.opacity < 1)
        o.opacity = `${Math.round(n.opacity * 100)}%`;
    if (Array.isArray(n.effects)) {
        const fx = n.effects.filter((e) => e && e.visible !== false).map((e) => (e.type === 'DROP_SHADOW' || e.type === 'INNER_SHADOW') && e.offset 
            ? `${e.type === 'INNER_SHADOW' ? 'inner ' : ''}${sumN(e.offset.x)} ${sumN(e.offset.y)} ${sumN(e.radius)} ${e.color ? sumHex(e.color) : ''}`.trim()
            : String(e.type).toLowerCase().replace(/_/g, ' '));
        if (fx.length)
            o.effects = fx.join(', ');
    }
    if (n.type === 'TEXT') {
        if (typeof n.characters === 'string')
            o.text = n.characters.length > 60 ? n.characters.slice(0, 57) + '…' : n.characters;
        const s = n.style;
        if (s)
            o.font = `${s.fontFamily || ''} ${s.fontWeight || ''} ${sumN(s.fontSize) || ''}${s.lineHeightPx ? '/' + sumN(s.lineHeightPx) : ''}`.replace(/\s+/g, ' ').trim();
    }
    return o;
}
/** A set's values as "<variant> › <layer path>: <property>" → value, plus its properties and description. */
function summarizeSet(node) {
    const out = {};
    const defs = node.componentPropertyDefinitions; 
    if (defs && typeof defs === 'object') {
        for (const k of Object.keys(defs).sort()) {
            const d = defs[k];
            const name = k.replace(/#[^#]*$/, '');
            out[`Property ${name}`] = d.type === 'VARIANT' ? `${(d.variantOptions || []).join(' / ')} (default ${d.defaultValue})` : `${String(d.type).toLowerCase()}, default ${JSON.stringify(d.defaultValue)}`;
        }
    }
    if (node.description)
        out.Description = node.description.length > 80 ? node.description.slice(0, 77) + '…' : node.description;
    const variants = node.type === 'COMPONENT_SET' ? (node.children || []).filter((c) => c.type === 'COMPONENT') : [node];
    for (const v of variants) {
        const walk = (n, path) => {
            const vals = sumLayer(n);
            for (const k of Object.keys(vals))
                out[`${path}: ${k}`] = vals[k];
            if (n.visible === false || n.type === 'INSTANCE')
                return;
            const seen = {};
            for (const c of (n.children || [])) {
                seen[c.name] = (seen[c.name] || 0) + 1;
                walk(c, `${path} › ${c.name}${seen[c.name] > 1 ? ` #${seen[c.name]}` : ''}`);
            }
        };
        walk(v, node.type === 'COMPONENT_SET' ? v.name : 'Component');
    }
    return out;
}
/** What differs between two summaries: before → now, per key (missing on one side: "—"). */
function diffSummary(before, now) {
    var _a, _b;
    const keys = new Set([...Object.keys(before), ...Object.keys(now)]);
    const out = [];
    for (const k of keys)
        if (before[k] !== now[k])
            out.push({ key: k, before: (_a = before[k]) !== null && _a !== void 0 ? _a : '—', now: (_b = now[k]) !== null && _b !== void 0 ? _b : '—' });
    return out;
}

// </fingerprint>

// ---------------------------------------------------------------------------------------------
// Scan: fingerprints of what a designer reviews (component sets and stand-alone components that are not icons, not
// inside instances or other components; variable collections), page by page.

function reviewableNodes(page) {
  const out = [];
  const inside = (n) => { for (let p = n.parent; p && p.type !== 'PAGE'; p = p.parent) if (p.type === 'COMPONENT' || p.type === 'COMPONENT_SET' || p.type === 'INSTANCE') return true; return false; };
  if (typeof page.findAllWithCriteria === 'function') {
    for (const n of page.findAllWithCriteria({ types: ['COMPONENT_SET', 'COMPONENT'] })) if (!inside(n) && (n.type === 'COMPONENT_SET' || !iconLike(n))) out.push(n);
    return out;
  }
  const walk = (n) => {
    for (const c of n.children || []) {
      if (c.type === 'COMPONENT_SET') out.push(c);
      else if (c.type === 'COMPONENT') { if (!iconLike(c)) out.push(c); }
      else if (c.type !== 'INSTANCE') walk(c);
    }
  };
  walk(page);
  return out;
}

async function scan(options) {
  const chosen = new Set(options.pages || figma.root.children.map((p) => p.id));
  const pages = figma.root.children.filter((p) => chosen.has(p.id));
  ctx.components = {}; ctx.componentSets = {}; ctx.svg = new Set(); ctx.png = new Set(); ctx.warnings = []; ctx.layers = 0;
  const sets = [];
  summaries = {};
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    ctx.page = `Page ${i + 1} of ${pages.length} (${page.name})`;
    figma.ui.postMessage({ type: 'scan-progress', text: `${ctx.page}`, done: i, total: pages.length });
    await page.loadAsync();
    for (const node of reviewableNodes(page)) {
      if (cancelled) throw new Error('Scan cancelled.');
      const json = await serialize(node, false);
      sets.push({ id: node.id, name: node.name, page: page.name, type: node.type, fp: fingerprintSet(json) });
      summaries[node.id] = summarizeSet(json);
    }
  }
  figma.ui.postMessage({ type: 'scan-progress', text: 'Reading variables', done: pages.length, total: pages.length });
  const variables = await variablesRest();
  const collections = Object.keys(variables.meta.variableCollections).map((id) => ({ id, name: variables.meta.variableCollections[id].name, fp: fingerprintCollection(variables.meta, id) }));
  figma.ui.postMessage({ type: 'scan-result', pages: pages.map((p) => p.name), sets, collections, warnings: ctx.warnings.length, at: new Date().toISOString() });
}

// ---------------------------------------------------------------------------------------------
// The export: pages one at a time, then renders, then the manifest. The UI zips and downloads.

async function exportFile(options) {
  const chosen = new Set(options.pages || figma.root.children.map((p) => p.id));
  const pages = figma.root.children.filter((p) => chosen.has(p.id));
  const scale = options.scale || 2;
  ctx.components = {}; ctx.componentSets = {}; ctx.svg = new Set(); ctx.png = new Set(); ctx.warnings = []; ctx.layers = 0;
  figma.ui.postMessage({ type: 'begin', total: pages.length });
  const pageList = [];
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    ctx.page = `Page ${i + 1} of ${pages.length} (${page.name})`;
    figma.ui.postMessage({ type: 'progress', text: `${ctx.page}: loading` });
    // One page at a time: loading all pages of a large file at once holds them all in memory.
    await page.loadAsync();
    const children = [];
    for (const c of page.children) children.push(await serialize(c, false));
    const file = `pages/${i}.json`;
    figma.ui.postMessage({ type: 'entry', name: file, text: JSON.stringify({ id: page.id, name: page.name, type: 'CANVAS', children }) });
    pageList.push({ id: page.id, name: page.name, file });
  }

  const renders = { svg: [], png: { scale, ids: [] } };
  const safe = (id) => id.replace(/:/g, '-').replace(/;/g, '_');
  const render = async (ids, kind) => {
    let n = 0;
    for (const id of ids) {
      if (cancelled) throw new Error('Export cancelled.');
      if (++n % 25 === 0) figma.ui.postMessage({ type: 'progress', text: `Rendering ${kind.toUpperCase()} ${n} of ${ids.length}` });
      const node = await figma.getNodeByIdAsync(id);
      if (!node || !('exportAsync' in node)) continue;
      try {
        if (kind === 'svg') {
          const bytes = await node.exportAsync({ format: 'SVG', svgOutlineText: true, svgIdAttribute: false });
          figma.ui.postMessage({ type: 'entry', name: `svg/${safe(id)}.svg`, bytes });
          renders.svg.push(id);
        } else {
          const bytes = await node.exportAsync({ format: 'PNG', constraint: { type: 'SCALE', value: scale } });
          figma.ui.postMessage({ type: 'entry', name: `png/${safe(id)}@${scale}x.png`, bytes });
          renders.png.ids.push(id);
        }
      } catch (e) {
        // A node Figma cannot render: ds-sync treats it as "no render", like the API.
        if (ctx.warnings.length < 500) ctx.warnings.push({ id, name: node.name, what: `${kind} render`, error: String(e && e.message ? e.message : e) });
      }
    }
  };
  await render([...ctx.svg], 'svg');
  if (options.renders !== false) await render([...ctx.png], 'png');

  figma.ui.postMessage({ type: 'progress', text: 'Reading styles and variables' });
  const { styles, nodes } = await stylesAndNodes();
  const variables = await variablesRest();
  const manifest = {
    format: options.review ? FORMAT_2 : FORMAT, plugin: PLUGIN_VERSION, fileKey: figma.fileKey || '', fileName: figma.root.name, exportedAt: new Date().toISOString(),
    pages: pageList, components: ctx.components, componentSets: ctx.componentSets, styles, styleNodes: nodes, variables, renders,
    warnings: ctx.warnings,
  };
  // @2: what the app reads (the engine ignores it): the pairing, the baseline reviewed against, and the review.
  if (options.review) {
    const b = binding();
    if (b) manifest.binding = { projectId: b.projectId };
    manifest.scope = 'full';
    manifest.baseline = options.review.baseline || {};
    manifest.changeSet = { items: options.review.items || [] };
  }
  figma.ui.postMessage({ type: 'entry', name: 'export.json', text: JSON.stringify(manifest) });
  figma.ui.postMessage({ type: 'done', purpose: options.purpose || 'download', summary: { pages: pageList.length, components: Object.keys(ctx.components).length, sets: Object.keys(ctx.componentSets).length, styles: Object.keys(styles).length, variables: Object.keys(variables.meta.variables).length, svg: renders.svg.length, png: renders.png.ids.length, layers: ctx.layers, warnings: ctx.warnings.length } });
}

// ---------------------------------------------------------------------------------------------
// The older variables-only format (generate.variablesExport).

function hex(c) {
  const ch = (v) => Math.round(v * 255).toString(16).padStart(2, '0');
  return '#' + ch(c.r) + ch(c.g) + ch(c.b) + (c.a !== undefined && c.a < 1 ? ch(c.a) : '');
}

async function variablesJson() {
  const collections = await figma.variables.getLocalVariableCollectionsAsync();
  const variables = await figma.variables.getLocalVariablesAsync();
  const collectionById = new Map(collections.map((c) => [c.id, c]));
  const variableById = new Map(variables.map((v) => [v.id, v]));
  const TYPES = { COLOR: 'C', FLOAT: 'F', STRING: 'S' };
  const out = {};
  async function convert(raw) {
    if (raw && typeof raw === 'object' && raw.type === 'VARIABLE_ALIAS') {
      const target = variableById.get(raw.id) || (await figma.variables.getVariableByIdAsync(raw.id));
      if (!target) return null;
      const col = collectionById.get(target.variableCollectionId) || (await figma.variables.getVariableCollectionByIdAsync(target.variableCollectionId));
      return col ? '@' + col.name + ':' + target.name : null;
    }
    if (raw && typeof raw === 'object' && 'r' in raw) return hex(raw);
    return raw;
  }
  for (const v of variables) {
    const col = collectionById.get(v.variableCollectionId);
    const type = TYPES[v.resolvedType];
    if (!col || !type) continue;
    let value;
    if (col.modes.length > 1) { value = {}; for (const m of col.modes) value[m.name] = await convert(v.valuesByMode[m.modeId]); }
    else value = await convert(v.valuesByMode[col.modes[0].modeId]);
    (out[col.name] = out[col.name] || []).push([v.name, type, value, (v.codeSyntax && v.codeSyntax.WEB) || '']);
  }
  return JSON.stringify({ _source: 'Figma file "' + figma.root.name + '", exported by the ds-sync plugin on ' + new Date().toISOString().slice(0, 10) + '. Re-export rather than editing by hand.', variables: out }, null, 2);
}

// ---------------------------------------------------------------------------------------------
// Components from screens: for a file with screens but no components (or a website rebuilt in Figma). Finds parts
// repeated across the screens (same layer structure), groups their looks into variants, and on the designer's say
// turns each into a real component set on a new page. Then the normal export works.

const GENERIC = /^(frame|group|rectangle|auto ?layout|container|wrapper|div|layer|vector|copy|instance)\s*\d*$/i;

function structure(n, depth) {
  if (n.type === 'TEXT') return 'T';
  if (SHAPES.has(n.type)) return 'V';
  if (n.type === 'RECTANGLE') return hasImage(n) ? 'I' : 'R';
  if (n.type === 'INSTANCE') return 'C';
  if (!('children' in n)) return n.type.slice(0, 2);
  if (depth > 5) return 'F';
  const kids = n.children.filter((c) => c.visible).map((c) => structure(c, depth + 1));
  return (n.type === 'GROUP' ? 'G' : 'F') + (n.layoutMode && n.layoutMode !== 'NONE' ? n.layoutMode[0] : '') + '[' + kids.join(',') + ']';
}
/** strokeWeight is figma.mixed (a symbol) when the sides differ: then the heaviest side. */
function weight(n) { const w = n.strokeWeight; if (typeof w === 'number') return w; return Math.max(0, ...['strokeTopWeight', 'strokeRightWeight', 'strokeBottomWeight', 'strokeLeftWeight'].map((k) => (typeof n[k] === 'number' ? n[k] : 0))); }
function hasImage(n) { return Array.isArray(n.fills) && n.fills.some((f) => f.type === 'IMAGE' && f.visible !== false); }
function solid(paints) {
  if (!Array.isArray(paints)) return null;
  const p = paints.find((f) => f.visible !== false && f.type === 'SOLID');
  return p ? { r: p.color.r, g: p.color.g, b: p.color.b, a: p.opacity === undefined ? 1 : p.opacity } : null;
}
function painted(n) {
  return !!(solid(n.fills) || (Array.isArray(n.strokes) && n.strokes.some((s) => s.visible !== false) && weight(n) > 0) || (Array.isArray(n.effects) && n.effects.some((e) => e.visible !== false)) || hasImage(n));
}
function texts(n) { const out = []; const walk = (x) => { if (x.type === 'TEXT') out.push(x); else if ('children' in x) for (const c of x.children) if (c.visible) walk(c); }; walk(n); return out; }
function countLayers(n) { let k = 0; const walk = (x) => { k++; if ('children' in x) for (const c of x.children) walk(c); }; walk(n); return k; }
function hsl(c) {
  const max = Math.max(c.r, c.g, c.b), min = Math.min(c.r, c.g, c.b), l = (max + min) / 2, d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === c.r ? ((c.g - c.b) / d + 6) % 6 : max === c.g ? (c.b - c.r) / d + 2 : (c.r - c.g) / d + 4;
  return { h: h * 60, s, l };
}
function hexOf(c) { const ch = (v) => Math.round(v * 255).toString(16).padStart(2, '0'); return c ? '#' + ch(c.r) + ch(c.g) + ch(c.b) : 'none'; }
function hueName(c) {
  const { h, s, l } = hsl(c);
  if (s < 0.15) return l > 0.9 ? 'White' : l < 0.15 ? 'Black' : 'Grey';
  return h < 15 || h >= 345 ? 'Danger' : h < 40 ? 'Orange' : h < 65 ? 'Warning' : h < 165 ? 'Success' : h < 195 ? 'Teal' : h < 255 ? 'Blue' : h < 290 ? 'Purple' : 'Pink';
}

/** What it probably is, from its shape, when the layer names do not say. */
function guessName(n) {
  const t = texts(n);
  const fill = solid(n.fills);
  const stroke = Array.isArray(n.strokes) && n.strokes.some((s) => s.visible !== false) && weight(n) > 0;
  const radius = typeof n.cornerRadius === 'number' ? n.cornerRadius : 0;
  const img = (function find(x) { if (hasImage(x)) return true; return 'children' in x && x.children.some(find); })(n);
  if (img && n.width <= 96 && Math.abs(n.width - n.height) < 2) return 'Avatar';
  if (img && t.length) return 'Card';
  if (t.length === 1 && n.height <= 30 && (fill || stroke) && radius > 0 && n.width < 200) return 'Badge';
  if (t.length <= 2 && n.height <= 64 && n.height >= 24 && fill && fill.a > 0.5 && n.width < 360) return 'Button';
  if (t.length <= 2 && n.height <= 64 && n.height >= 28 && stroke && !fill && n.width >= 140) return 'Text field';
  if (t.length <= 2 && n.height <= 56 && stroke && n.width < 220) return 'Button';
  if (t.length >= 2 && n.height >= 80) return 'Card';
  if (t.length >= 1 && n.height <= 72 && n.width >= 240) return 'List item';
  return null;
}

/** The candidates: groups of two or more layers with the same structure, inside the screens. */
async function findComponents(options) {
  const scope = options.scope === 'selection' && figma.currentPage.selection.length ? figma.currentPage.selection : figma.currentPage.children;
  const groups = new Map();
  let screens = 0;
  const walk = (n, depth) => {
    if (!n.visible || n.type === 'COMPONENT' || n.type === 'COMPONENT_SET' || n.type === 'INSTANCE') return;
    if (depth > 0 && (n.type === 'FRAME' || n.type === 'GROUP') && n.width >= 8 && n.height >= 8 && n.width <= 900 && n.height <= 700) {
      const layers = countLayers(n);
      if (layers >= 2 && layers <= 60 && (painted(n) || (n.layoutMode && n.layoutMode !== 'NONE')) && texts(n).length) {
        const key = structure(n, 0);
        const g = groups.get(key) || { key, nodes: [] };
        g.nodes.push(n);
        groups.set(key, g);
      }
    }
    if ('children' in n && depth < 12) for (const c of n.children) walk(c, depth + 1);
  };
  for (const s of scope) { screens++; walk(s, 0); }
  const list = [...groups.values()].filter((g) => g.nodes.length >= 2);
  // A structure that only ever appears inside a bigger repeated one in the same place is part of it: keep both (a card
  // and its button are both components), but drop groups whose layers are all the same few layers (a single column).
  const out = [];
  let i = 0;
  for (const g of list.sort((a, b) => b.nodes.length - a.nodes.length).slice(0, 40)) {
    const names = g.nodes.map((n) => n.name).filter((x) => !GENERIC.test(x.trim()));
    const named = names.length ? mostCommon(names) : null;
    const guess = guessName(g.nodes[0]);
    const looks = variantsOf(g.nodes);
    let thumb = null;
    try { thumb = await looks[0].sample.exportAsync({ format: 'PNG', constraint: { type: 'WIDTH', value: Math.min(240, Math.max(40, Math.round(looks[0].sample.width * 1.5))) } }); } catch (e) { /* no thumbnail */ }
    out.push({
      key: g.key, name: named || guess || `Component ${++i}`, guessed: !named, count: g.nodes.length, w: Math.round(g.nodes[0].width), h: Math.round(g.nodes[0].height),
      variants: looks.map((v) => v.label), axes: axesOf(looks), ids: g.nodes.map((n) => n.id), thumb, pick: !!(named || guess),
    });
  }
  figma.ui.postMessage({ type: 'found-components', screens, candidates: out, page: figma.currentPage.name });
}
function mostCommon(list) { const m = new Map(); for (const x of list) m.set(x, (m.get(x) || 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1])[0][0]; }

/** The distinct looks (fill, text colour, stroke) and sizes (height, 4 px apart) of a group's layers. */
function variantsOf(nodes) {
  const lookKey = (n) => { const t = texts(n)[0]; return [hexOf(solid(n.fills)), t ? hexOf(solid(t.fills)) : '', Array.isArray(n.strokes) && n.strokes.some((s) => s.visible !== false) && weight(n) > 0 ? hexOf(solid(n.strokes)) : 'none'].join('|'); };
  const looks = new Map();
  for (const n of nodes) { const k = lookKey(n); const l = looks.get(k) || { key: k, nodes: [] }; l.nodes.push(n); looks.set(k, l); }
  const sorted = [...looks.values()].sort((a, b) => b.nodes.length - a.nodes.length).slice(0, 6);
  const used = new Set();
  let primary = false;
  for (const l of sorted) {
    const n = l.nodes[0];
    const fill = solid(n.fills);
    const stroke = Array.isArray(n.strokes) && n.strokes.some((s) => s.visible !== false) && weight(n) > 0;
    let name = !fill || fill.a < 0.05 ? (stroke ? 'Outline' : 'Ghost') : hsl(fill).s > 0.25 && hsl(fill).l > 0.12 && hsl(fill).l < 0.9 ? (primary ? hueName(fill) : 'Primary') : hsl(fill).l < 0.25 ? 'Dark' : 'Secondary';
    if (name === 'Primary') primary = true;
    let x = name; for (let i = 2; used.has(x); i++) x = name + ' ' + i;
    used.add(x); l.name = x;
  }
  const heights = [...new Set(nodes.map((n) => Math.round(n.height)))].sort((a, b) => a - b);
  const buckets = [];
  for (const h of heights) { const last = buckets[buckets.length - 1]; if (last && h - last[0] <= 3) last.push(h); else buckets.push([h]); }
  const SIZES = { 2: ['Small', 'Large'], 3: ['Small', 'Medium', 'Large'], 4: ['XSmall', 'Small', 'Medium', 'Large'], 5: ['XSmall', 'Small', 'Medium', 'Large', 'XLarge'] };
  const kept = buckets.slice(0, 5);
  const size = (h) => { if (kept.length < 2) return null; const i = kept.findIndex((b) => Math.round(h) >= b[0] - 1 && Math.round(h) <= b[b.length - 1] + 1); return i >= 0 ? SIZES[kept.length][i] : null; };
  const variants = new Map();
  for (const l of sorted) for (const n of l.nodes) {
    const props = {};
    if (sorted.length > 1) props.Variant = l.name;
    const s = size(n.height);
    if (s) props.Size = s;
    const key = JSON.stringify(props);
    const v = variants.get(key) || { props, sample: n, nodes: [] };
    v.nodes.push(n);
    variants.set(key, v);
  }
  return [...variants.values()].map((v) => Object.assign(v, { label: Object.keys(v.props).length ? Object.values(v.props).join(' · ') : 'Default', name: Object.keys(v.props).length ? Object.entries(v.props).map(([k, x]) => k + '=' + x).join(', ') : 'Default' }));
}
function axesOf(looks) { const axes = {}; for (const v of looks) for (const [k, x] of Object.entries(v.props)) { axes[k] = axes[k] || []; if (!axes[k].includes(x)) axes[k].push(x); } return axes; }

async function loadFonts(node) {
  for (const t of texts(node)) {
    try {
      if (t.fontName === figma.mixed) { for (const f of t.getRangeAllFontNames(0, t.characters.length)) await figma.loadFontAsync(f); }
      else await figma.loadFontAsync(t.fontName);
    } catch (e) { /* a missing font: the text stays as it is */ }
  }
}

/** Turns the chosen groups into component sets on a new page; optionally swaps the screens' layers for instances. */
async function makeComponents(options) {
  const chosen = options.groups || [];
  if (!chosen.length) throw new Error('Tick at least one component.');
  let page = figma.root.children.find((p) => p.name === 'Components (ds-sync)');
  if (!page) { page = figma.createPage(); page.name = 'Components (ds-sync)'; }
  await page.loadAsync();
  let y = page.children.reduce((m, c) => Math.max(m, c.y + c.height + 80), 0);
  const made = [];
  let replaced = 0;
  for (const g of chosen) {
    const nodes = [];
    for (const id of g.ids) { const n = await figma.getNodeByIdAsync(id); if (n && !n.removed) nodes.push(n); }
    if (!nodes.length) continue;
    figma.ui.postMessage({ type: 'make-progress', text: `Making ${g.name}` });
    const variants = variantsOf(nodes);
    const comps = [];
    for (const v of variants) {
      await loadFonts(v.sample);
      const copy = v.sample.clone();
      page.appendChild(copy);
      const comp = figma.createComponentFromNode(copy);
      comp.name = v.name;
      comps.push({ comp, v });
    }
    let set;
    if (comps.length > 1) {
      set = figma.combineAsVariants(comps.map((c) => c.comp), page);
      set.name = g.name;
      set.layoutMode = 'HORIZONTAL'; set.layoutWrap = 'WRAP'; set.itemSpacing = 24; set.counterAxisSpacing = 24;
      set.paddingLeft = set.paddingRight = set.paddingTop = set.paddingBottom = 24;
      set.primaryAxisSizingMode = 'AUTO'; set.counterAxisSizingMode = 'AUTO';
      set.strokes = [{ type: 'SOLID', color: { r: 0.59, g: 0.28, b: 1 } }]; set.dashPattern = [8, 4]; set.cornerRadius = 8;
    } else { set = comps[0].comp; set.name = g.name; }
    set.x = 0; set.y = y; y += set.height + 80;
    set.description = `Made by ds-sync from ${nodes.length} layers on "${figma.currentPage.name}".`;
    // The first text as a Text property, so the label is not a variant of its own.
    const firstText = texts(comps[0].comp)[0];
    if (firstText && comps.every((c) => texts(c.comp).length)) {
      try {
        const prop = set.addComponentProperty(g.name === 'Text field' ? 'Placeholder' : 'Label', 'TEXT', firstText.characters.slice(0, 80) || g.name);
        for (const c of comps) texts(c.comp)[0].componentPropertyReferences = { characters: prop };
      } catch (e) { /* mixed fonts: keep the text as it is */ }
    }
    if (options.replace) {
      for (const c of comps) for (const n of c.v.nodes) {
        try {
          const parent = n.parent;
          if (!parent || n.removed) continue;
          const inst = c.comp.createInstance();
          const index = parent.children.indexOf(n);
          parent.insertChild(index, inst);
          if (!('layoutMode' in parent) || parent.layoutMode === 'NONE') { inst.x = n.x; inst.y = n.y; }
          const from = texts(n)[0];
          const to = texts(inst)[0];
          if (from && to && from.characters !== to.characters) { await loadFonts(inst); to.characters = from.characters; }
          n.remove();
          replaced++;
        } catch (e) { /* a layer Figma will not swap stays */ }
      }
    }
    made.push({ name: g.name, variants: comps.length });
  }
  figma.ui.postMessage({ type: 'made-components', made, replaced, pageId: page.id, pageName: page.name });
}
