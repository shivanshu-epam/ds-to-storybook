/**
 * A design system read from a website says so: the docs and stories ds-sync writes speak of Figma (its usual source),
 * and for a website those words would mislead the reader. Only reader-facing prose changes; code, story ids and file
 * names stay as they are, so the visual check and the rest of ds-sync find everything where they expect it.
 */
import type { GeneratedFile } from '../generate/templates/common.ts';

const PHRASES: [string | RegExp, string][] = [
  ['every property at its Figma default', 'every property as the website shows it'],
  ['visuals come from Figma', 'visuals come from the website'],
  ['Visuals come from Figma', 'Visuals come from the website'],
  ['in each Figma mode', 'in each mode'],
  ['in every Figma mode', 'in every mode'],
  ['Figma properties mapped', 'properties mapped'],
  ['Design review (Figma links, visual check', 'Design review (visual check against the website'],
  ['follows Figma, for the design-system team', 'follows the website, for the design-system team'],
  ['what Figma does not specify', 'what the website does not show'],
  ['what Figma did not specify', 'what the website did not show'],
  ['recognised from the Figma structure', 'recognised from the page structure'],
  ['Every Figma variant once, at its Figma width', 'Every look the website uses once, at its width on the site'],
  ['to compare with Figma', 'to compare with the website'],
  ['name: "Figma variants"', 'name: "Variants on the site"'],
  ["name: 'Figma variants'", "name: 'Variants on the site'"],
  ['<th scope="col">Figma</th>', '<th scope="col">Design</th>'],
  ['<h2>Figma to code</h2>', '<h2>Design to code</h2>'],
  [/(["'`])Figma: /g, '$1Design: '],
];

/** Docs pages, stories and the docs helper: where a reader sees the words. */
const READ = /(\.mdx|\.stories\.tsx?|\/FigmaDocs\.tsx)$/;

export function websiteWording(files: GeneratedFile[]): GeneratedFile[] {
  return files.map((f) => {
    if (f.binary || f.copyFrom || !READ.test(f.path)) return f;
    let content = f.content;
    for (const [from, to] of PHRASES) content = typeof from === 'string' ? content.split(from).join(to) : content.replace(from, to);
    return content === f.content ? f : { ...f, content };
  });
}
