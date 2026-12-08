// A fake Figma file and `figma` API for testing plugin/code.js outside Figma: a component set, an icon, an instance of a
// broken component set (its properties throw Figma's error), and a doc page made of instances. Plus what the plugin's
// review and pairing use: clientStorage (this computer), shared plugin data (the file), the current user, the canvas.
//
// Options change the file the way a designer would: `padding` (the variant's horizontal padding), `moveX` (moves the
// set on the canvas), `propName` (renames the Size property), `background` (the variable's value). `storage` and
// `shared` carry clientStorage and shared plugin data over from an earlier run (the same computer, the same file).
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

export async function loadPlugin(codeUrl, opts = {}) {
  const mixed = Symbol('mixed');
  const posted = [];
  const notes = [];
  const viewed = [];
  let onmessage;
  const dx = opts.moveX ?? 0;
  const pad = opts.padding ?? 16;
  const prop = opts.propName ?? 'Size';
  const solid = (r, g, b) => ({ type: 'SOLID', visible: true, opacity: 1, blendMode: 'NORMAL', color: { r, g, b } });
  const at = (x, y, width = 24, height = 24) => ({ x: x + dx, y, width, height });
  const base = (id, name, type, extra = {}) => ({
    id, name, type, visible: true, opacity: 1, rotation: 0, absoluteBoundingBox: at(0, 0), absoluteRenderBounds: at(0, 0),
    fills: [], strokes: [], strokeWeight: 1, strokeAlign: 'INSIDE', dashPattern: [], effects: [], cornerRadius: 0, layoutMode: 'NONE', constraints: { horizontal: 'MIN', vertical: 'MIN' },
    exportAsync: async ({ format }) => new Uint8Array(format === 'SVG' ? [60, 115, 118, 103, 47, 62] : [137, 80, 78, 71]),
    ...extra,
  });
  const text = (id, chars) => base(id, 'Label', 'TEXT', {
    characters: chars, textAlignHorizontal: 'LEFT', fills: mixed,
    getStyledTextSegments: () => [{ fontName: { family: 'IBM Plex Sans', style: 'Regular' }, fontSize: 14, fontWeight: 400, letterSpacing: { unit: 'PERCENT', value: 1 }, lineHeight: { unit: 'PIXELS', value: 18 }, textCase: 'ORIGINAL', textDecoration: 'NONE', fills: [solid(0, 0, 0)] }],
  });
  const icon = base('9:1', 'icons/add', 'COMPONENT', { key: 'kIcon', description: '', absoluteBoundingBox: { x: 500, y: 0, width: 24, height: 24 }, absoluteRenderBounds: { x: 500, y: 0, width: 24, height: 24 }, children: [base('9:2', 'Vector', 'VECTOR', { absoluteBoundingBox: { x: 500, y: 0, width: 24, height: 24 }, absoluteRenderBounds: { x: 500, y: 0, width: 24, height: 24 } })] });
  const variant = base('2:1', `${prop}=Small`, 'COMPONENT', { key: 'k1', description: '', absoluteBoundingBox: at(10, 10, 120, 40), absoluteRenderBounds: at(10, 10, 120, 40), layoutMode: 'HORIZONTAL', itemSpacing: 8, paddingLeft: pad, paddingRight: pad, paddingTop: 0, paddingBottom: 0, primaryAxisAlignItems: 'CENTER', counterAxisAlignItems: 'CENTER', fills: [solid(0.06, 0.38, 1)] });
  const set = base('2:0', 'Button', 'COMPONENT_SET', { key: 'k0', description: 'Buttons', absoluteBoundingBox: at(0, 0, 200, 60), absoluteRenderBounds: at(0, 0, 200, 60), children: [variant], componentPropertyDefinitions: { [prop]: { type: 'VARIANT', defaultValue: 'Small', variantOptions: ['Small'] } } });
  variant.parent = set;
  // An instance inside the component: its contents matter. One child is an instance of a broken set.
  const iconInstance = base('I2:1;9:1', 'icon', 'INSTANCE', { getMainComponentAsync: async () => icon, componentProperties: {}, overrides: [], children: [base('I2:1;9:2', 'Vector', 'VECTOR')] });
  const broken = base('I2:1;5:5', 'broken', 'INSTANCE', { getMainComponentAsync: async () => null, overrides: [], children: [] });
  Object.defineProperty(broken, 'componentProperties', { get() { throw new Error('in get_componentProperties: Component set for node has existing errors'); } });
  variant.children = [iconInstance, text('2:5', 'Button'), broken];
  for (const c of variant.children) c.parent = variant;
  // A doc page made of instances: kept without their contents.
  const docInstance = base('7:1', 'Doc card', 'INSTANCE', { getMainComponentAsync: async () => variant, componentProperties: { [prop]: { type: 'VARIANT', value: 'Small' } }, overrides: [], children: [text('I7:1;2:5', 'Hidden inside')] });
  // Page 1 answers findAllWithCriteria (as Figma does); page 2 does not, so the plugin walks it.
  const page1 = { id: '1:0', name: 'Button', type: 'PAGE', loadAsync: async () => {}, children: [set, icon], selection: [] };
  page1.findAllWithCriteria = ({ types }) => {
    const out = [];
    const walk = (n) => { for (const c of n.children || []) { if (types.includes(c.type)) out.push(c); walk(c); } };
    walk(page1);
    return out;
  };
  const page2 = { id: '6:0', name: 'Docs', type: 'PAGE', loadAsync: async () => {}, children: [docInstance], selection: [] };
  set.parent = page1; icon.parent = page1; docInstance.parent = page2;
  const nodes = new Map([['2:0', set], ['2:1', variant], ['9:1', icon], ['9:2', icon.children[0]], ['I2:1;9:2', iconInstance.children[0]]]);

  const storage = new Map(Object.entries(opts.storage ?? {}));
  const shared = new Map(Object.entries(opts.shared ?? {}));
  const background = opts.background ?? { r: 1, g: 1, b: 1, a: 1 };
  const figma = {
    mixed, fileKey: 'CARBONKEY', currentUser: { id: 'u1', name: 'Dana Designer' }, currentPage: page2,
    root: {
      name: 'Carbon test', children: [page1, page2],
      getSharedPluginData: (ns, key) => shared.get(`${ns}:${key}`) ?? '',
      setSharedPluginData: (ns, key, value) => { if (value.length > 100_000) throw new Error('Shared plugin data is limited to 100 kB per entry.'); shared.set(`${ns}:${key}`, value); },
    },
    clientStorage: {
      getAsync: async (key) => (storage.has(key) ? JSON.parse(storage.get(key)) : undefined),
      setAsync: async (key, value) => { storage.set(key, JSON.stringify(value)); },
    },
    showUI() {}, closePlugin() {}, notify: (t) => notes.push(t),
    setCurrentPageAsync: async (p) => { figma.currentPage = p; },
    viewport: { scrollAndZoomIntoView: (n) => viewed.push(n.map((x) => x.id)) },
    ui: { postMessage: (m) => posted.push(m), set onmessage(f) { onmessage = f; } },
    loadAllPagesAsync: async () => { throw new Error('should load page by page'); },
    getNodeByIdAsync: async (id) => nodes.get(id) ?? null,
    getLocalPaintStylesAsync: async () => [{ id: 'S:p1,', key: 'p1', name: 'Brand/Blue', description: '', paints: [solid(0.06, 0.38, 1)] }],
    getLocalTextStylesAsync: async () => [{ id: 'S:t1,', key: 't1', name: 'Body/Regular', description: '', fontName: { family: 'IBM Plex Sans', style: 'SemiBold' }, fontSize: 14, lineHeight: { unit: 'PERCENT', value: 140 }, letterSpacing: { unit: 'PIXELS', value: 0 } }],
    getLocalEffectStylesAsync: async () => [],
    variables: { getLocalVariableCollectionsAsync: async () => [{ id: 'C:1', name: 'Theme', modes: [{ modeId: 'm1', name: 'White' }], defaultModeId: 'm1', variableIds: ['V:1'] }], getLocalVariablesAsync: async () => [{ id: 'V:1', name: 'background', variableCollectionId: 'C:1', resolvedType: 'COLOR', codeSyntax: {}, valuesByMode: { m1: background }, scopes: ['ALL_SCOPES'] }] },
  };
  vm.runInNewContext(readFileSync(codeUrl, 'utf8'), { figma, __html__: '', setTimeout, console, Math, JSON, Object, Array, Set, Map, Promise, String, Error, Symbol, Uint8Array });
  await new Promise((r) => setTimeout(r, 0)); // the plugin sends `ready` as it starts
  const send = async (msg) => { await onmessage(msg); };
  return { posted, notes, viewed, figma, send, state: () => ({ storage: Object.fromEntries(storage), shared: Object.fromEntries(shared) }) };
}

/** Starts the plugin and runs "Export for ds-sync" (with renders), as the first tests do. */
export async function runPlugin(codeUrl, opts) {
  const p = await loadPlugin(codeUrl, opts);
  await p.send({ type: 'export', options: { renders: true, scale: 2 } });
  return p.posted;
}
