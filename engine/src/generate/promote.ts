import type { IRComponentSet, IRPart, IRVariant } from '../ir/types.ts';

type Promoted = { set: IRComponentSet; property: string; layer: string; examples: string[] };

const ownerMap = (sets: IRComponentSet[]) => {
  const owner = new Map<string, IRComponentSet>();
  for (const s of sets) for (const v of s.variants) owner.set(v.nodeId, s);
  return owner;
};

/** The variant whose every variant property has its default value. */
const baseVariant = (set: IRComponentSet): IRVariant => {
  const axes = set.properties.filter((x) => x.type === 'VARIANT');
  return set.variants.find((v) => axes.every((a) => v.values[a.name] === a.default)) ?? set.variants[0]!;
};

/**
 * Makes a fixed text layer a text property of its set, as if the designer had bound it: the layer reads the new
 * property, defaulting to the base variant's text (per variant when the samples differ). Returns the property name.
 */
function promoteLayer(set: IRComponentSet, path: string): string {
  const layers = set.variants.flatMap((v) => v.parts.filter((x) => x.path === path && x.type === 'TEXT'));
  const varies = new Set(layers.map((x) => x.text)).size > 1;
  const text = baseVariant(set).parts.find((x) => x.path === path && x.type === 'TEXT')?.text ?? layers[0]!.text!;
  const leaf = path.split('/').pop()!.replace(/^[_.\s-]+/, '');
  const words = leaf.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim();
  let name = words ? words[0]!.toUpperCase() + words.slice(1) : 'Text';
  const taken = new Set(set.properties.map((x) => x.name.toLowerCase()));
  if (taken.has(name.toLowerCase())) name = `${name} text`;
  set.properties.push({ name, rawName: name, type: 'TEXT', default: text, promotedFrom: path, ...(varies ? { promotedVaries: true } : {}) });
  for (const l of layers) l.refs = { ...l.refs, characters: name };
  return name;
}

/**
 * Fixed text that other components change where they place a component (a list item's headline, a menu sets to
 * "Bubble tea") is content, not decoration: without a prop, code could never show anything but Figma's sample text.
 * Figma has no text property for it, so one is added here, before generating, as if the designer had bound the layer:
 * the layer reads the new property, and every placement passes the text it shows.
 *
 * Where the layer's sample text differs per variant (a list item's "Menu item" in its menu type), the prop defaults to
 * the variant's own text, so an unset prop renders as Figma does. Returns what was promoted, with up to three example texts each, for the generation report.
 */
export function promoteOverriddenText(sets: IRComponentSet[], eligible: (set: IRComponentSet) => boolean): Promoted[] {
  const owner = ownerMap(sets);

  // Set -> layer path -> texts placements show instead of the component's own.
  const changed = new Map<IRComponentSet, Map<string, Set<string>>>();
  for (const s of sets) for (const v of s.variants) for (const p of v.parts) {
    if (p.type !== 'INSTANCE' || !p.innerTexts || !p.instanceComponentId) continue;
    const nested = owner.get(p.instanceComponentId);
    if (!nested || nested === s || !eligible(nested)) continue;
    const variant = nested.variants.find((x) => x.nodeId === p.instanceComponentId)!;
    for (const [path, text] of Object.entries(p.innerTexts)) {
      const layer = variant.parts.find((x) => x.path === path && x.type === 'TEXT');
      if (!layer || layer.refs?.characters || layer.text === undefined || layer.text === text || !text.trim()) continue;
      const paths = changed.get(nested) ?? new Map<string, Set<string>>();
      paths.set(path, (paths.get(path) ?? new Set()).add(text));
      changed.set(nested, paths);
    }
  }

  const out: Promoted[] = [];
  for (const [set, paths] of changed) {
    for (const [path, texts] of paths) {
      const name = promoteLayer(set, path);
      // Every placement that changes the text passes it; one that shows the placed variant's own text passes nothing.
      for (const s of sets) for (const v of s.variants) for (const p of v.parts) {
        if (p.type !== 'INSTANCE' || !p.instanceComponentId || owner.get(p.instanceComponentId) !== set) continue;
        const placed = set.variants.find((x) => x.nodeId === p.instanceComponentId)?.parts.find((x) => x.path === path && x.type === 'TEXT')?.text;
        const shown = p.innerTexts?.[path];
        if (shown !== undefined && shown !== placed) p.instanceProps = { ...p.instanceProps, [name]: shown };
      }
      out.push({ set, property: name, layer: path, examples: [...texts].slice(0, 3) });
    }
  }
  return out;
}

/**
 * A text property that Figma binds to no layer does nothing in Figma: placements change the text inside a nested
 * component directly (InputField's Value/Text is "Enter your email", and so is the text of its control's value
 * layer, but the property is not connected to it; a form shows "Jordan Lee" by overriding that layer). The
 * designer's intent is clear when the property's default is the text of exactly one layer inside one nested
 * component of the default variant: the property is passed to that component's text prop (made one if the layer
 * has none, as promoteOverriddenText does), defaulting per variant to the text Figma shows there.
 *
 * Placements of the set then pass the text Figma shows inside them, not the unconnected property's value, and only
 * where it differs from the placed variant's own text. Returns what was bound, for the generation report.
 */
export function bindUnboundText(sets: IRComponentSet[], eligible: (set: IRComponentSet) => boolean): { set: IRComponentSet; property: string; nested: IRComponentSet; layer: string }[] {
  const owner = ownerMap(sets);
  const out: { set: IRComponentSet; property: string; nested: IRComponentSet; layer: string }[] = [];
  for (const set of sets) {
    if (!eligible(set)) continue;
    const bound = new Set(set.variants.flatMap((v) => v.parts.flatMap((p) => (p.refs?.characters ? [p.refs.characters] : []))));
    const base = baseVariant(set);
    for (const prop of set.properties) {
      if (prop.type !== 'TEXT' || prop.promotedFrom || prop.passesTo || bound.has(prop.name) || !String(prop.default).trim()) continue;
      const hits = base.parts.flatMap((p) => (p.type === 'INSTANCE' && !p.hidden && p.instanceComponentId
        ? Object.entries(p.innerTexts ?? {}).filter(([, t]) => t === prop.default).map(([layer]) => ({ part: p, layer }))
        : []));
      if (hits.length !== 1) continue;
      const { part, layer } = hits[0]!;
      const nested = owner.get(part.instanceComponentId!);
      if (!nested || nested === set || !eligible(nested)) continue;
      const own = nested.variants.find((x) => x.nodeId === part.instanceComponentId)?.parts.find((x) => x.path === layer && x.type === 'TEXT');
      if (!own || own.text === undefined) continue;
      const target = own.refs?.characters ?? promoteLayer(nested, layer);
      const shownIn = (v: IRVariant) => v.parts.find((x: IRPart) => x.path === part.path && x.type === 'INSTANCE')?.innerTexts?.[layer];
      const varies = new Set(set.variants.map(shownIn).filter((t) => t !== undefined)).size > 1;
      prop.passesTo = { part: part.path, layer, prop: target };
      if (varies) prop.promotedVaries = true;
      // Placements: the text Figma shows inside them, where it differs from the placed variant's own.
      for (const s of sets) for (const v of s.variants) for (const p of v.parts) {
        if (p.type !== 'INSTANCE' || !p.instanceComponentId || owner.get(p.instanceComponentId) !== set) continue;
        const placed = set.variants.find((x) => x.nodeId === p.instanceComponentId);
        const shown = p.innerTexts?.[`${part.path}/${layer}`];
        const { [prop.name]: _unused, ...rest } = p.instanceProps ?? {};
        p.instanceProps = shown !== undefined && placed && shown !== shownIn(placed) ? { ...rest, [prop.name]: shown } : rest;
      }
      out.push({ set, property: prop.name, nested, layer });
    }
  }
  return out;
}
