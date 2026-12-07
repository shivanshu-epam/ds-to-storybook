import type { IRComponentSet } from '../ir/types.ts';

/**
 * Fixed text that other components change where they place a component (a list item's headline, a menu sets to
 * "Bubble tea") is content, not decoration: without a prop, code could never show anything but Figma's sample text.
 * Figma has no text property for it, so one is added here, before generating, as if the designer had bound the layer:
 * the layer reads the new property, and every placement passes the text it shows.
 *
 * Where the layer's sample text differs per variant (a list item's "Menu item" in its menu type), the prop defaults to
 * the variant's own text, so an unset prop renders as Figma does. Returns what was promoted, with up to three example texts each, for the generation report.
 */
export function promoteOverriddenText(sets: IRComponentSet[], eligible: (set: IRComponentSet) => boolean): { set: IRComponentSet; property: string; layer: string; examples: string[] }[] {
  const owner = new Map<string, IRComponentSet>();
  for (const s of sets) for (const v of s.variants) owner.set(v.nodeId, s);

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

  const out: { set: IRComponentSet; property: string; layer: string; examples: string[] }[] = [];
  for (const [set, paths] of changed) {
    for (const [path, texts] of paths) {
      const layers = set.variants.flatMap((v) => v.parts.filter((x) => x.path === path && x.type === 'TEXT'));
      const varies = new Set(layers.map((x) => x.text)).size > 1;
      // The default: the text in the variant whose every variant property has its default value.
      const axes = set.properties.filter((x) => x.type === 'VARIANT');
      const base = set.variants.find((v) => axes.every((a) => v.values[a.name] === a.default)) ?? set.variants[0]!;
      const text = base.parts.find((x) => x.path === path && x.type === 'TEXT')?.text ?? layers[0]!.text!;
      const leaf = path.split('/').pop()!.replace(/^[_.\s-]+/, '');
      const words = leaf.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim();
      let name = words ? words[0]!.toUpperCase() + words.slice(1) : 'Text';
      const taken = new Set(set.properties.map((x) => x.name.toLowerCase()));
      if (taken.has(name.toLowerCase())) name = `${name} text`;
      set.properties.push({ name, rawName: name, type: 'TEXT', default: text, promotedFrom: path, ...(varies ? { promotedVaries: true } : {}) });
      for (const l of layers) l.refs = { ...l.refs, characters: name };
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
