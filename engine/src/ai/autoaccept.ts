// The AI's own approvals. A variant the AI judged "accept", sure enough, is accepted without a person when every one of
// its open differences is small, by fixed rules per kind of difference: the same rules for every project, so a person can
// predict what the AI may approve alone. Everything else waits for a person, with the AI's verdict and reason beside it.
//
//   size and position   at most 2px (or 2% of the size) apart
//   colour              each of red, green and blue within 12 of 255 (a shade no one tells apart at a glance)
//   other style values  at most 0.5px apart (font size, line height, letter spacing, radius, border)
//   pixels              under 5% of the variant's pixels differ, and its size and colours pass the rules above
//   anything else       a person: a missing or extra layer, a fixed value where Figma binds a variable, a layer that does
//                       not grow like the design, a failing story or accessibility check change what the component does
//
// A difference waiting for a font (class "setup") is never accepted: it goes away once the font loads. Each approval is
// kept like a person's (the decisions file, by "ai:… (auto)", with the AI's reason), so it is listed with the accepted
// ones and a person can reopen it.
import type { AcceptedFinding, DecisionsFile } from '../decisions/decisions.ts';
import type { Finding } from '../check/findings.ts';
import { groupKey, type Verdict } from './verdicts.ts';

export const AUTO_RULES = { confidence: 0.8, px: 2, relative: 0.02, channel: 12, style: 0.5, pixels: 5 } as const;

const num = (s: string | undefined) => { const m = /(-?\d+(?:\.\d+)?)/.exec(s ?? ''); return m ? Number(m[1]) : undefined; };
const round = (n: number) => Math.round(n * 100) / 100;

/** #rgb, #rrggbb or #rrggbbaa (alpha as a fourth channel), or rgb()/rgba(). */
export function rgba(s: string | undefined): number[] | undefined {
  const t = (s ?? '').trim().toLowerCase();
  const hex = /#([0-9a-f]{3,8})\b/.exec(t)?.[1];
  if (hex) {
    const h = hex.length <= 4 ? [...hex].map((c) => c + c).join('') : hex;
    if (h.length !== 6 && h.length !== 8) return undefined;
    return [0, 2, 4, 6].map((i) => (i < h.length ? parseInt(h.slice(i, i + 2), 16) : 255));
  }
  const fn = /rgba?\(([^)]+)\)/.exec(t)?.[1];
  if (fn) {
    const p = fn.split(/[\s,/]+/).filter(Boolean).map(Number);
    if (p.length < 3 || p.some((x) => Number.isNaN(x))) return undefined;
    return [p[0]!, p[1]!, p[2]!, p[3] === undefined ? 255 : p[3] <= 1 ? Math.round(p[3] * 255) : p[3]];
  }
  return undefined;
}

/** How far apart two colours are: the largest difference of one channel, out of 255 (undefined: not colours). */
export function colourGap(a: string | undefined, b: string | undefined): number | undefined {
  const x = rgba(a), y = rgba(b);
  return x && y ? Math.max(...x.map((v, i) => Math.abs(v - y[i]!))) : undefined;
}

/** Undefined when the difference is small enough for the AI to accept alone; otherwise why a person has to look. */
export function bigDifference(f: Finding): string | undefined {
  if (f.class === 'setup') return 'it waits for a font to load';
  switch (f.dimension) {
    case 'layout': {
      const e = num(f.expected), a = num(f.actual);
      if (e === undefined || a === undefined) return `${f.property} could not be compared`;
      const d = Math.abs(e - a);
      return d <= AUTO_RULES.px || d <= Math.abs(e) * AUTO_RULES.relative ? undefined : `${f.property} is ${round(d)}px off`;
    }
    case 'style': {
      const gap = colourGap(f.expected, f.actual);
      if (gap !== undefined) return gap <= AUTO_RULES.channel ? undefined : `the ${f.property} differs (${f.expected} → ${f.actual})`;
      const e = num(f.expected), a = num(f.actual);
      if (e === undefined || a === undefined || /font-family|font-weight|font-style|text-transform|text-decoration/.test(f.property)) return `the ${f.property} differs`;
      return Math.abs(e - a) <= AUTO_RULES.style ? undefined : `the ${f.property} is ${round(Math.abs(e - a))}px off`;
    }
    case 'visual': {
      // "1.69% of pixels differ (size: Figma 70×22, Storybook 68×22)" or "(colour: Figma #0f62fe, Storybook #ffffff)".
      const share = num(f.actual);
      if (share === undefined) return 'its pixels could not be compared';
      if (share >= AUTO_RULES.pixels) return `${round(share)}% of its pixels differ`;
      const size = /size: Figma (\d+(?:\.\d+)?)×(\d+(?:\.\d+)?), Storybook (\d+(?:\.\d+)?)×(\d+(?:\.\d+)?)/.exec(f.actual ?? '');
      if (size) {
        const [, fw, fh, cw, ch] = size.map(Number);
        if (Math.abs(fw! - cw!) > AUTO_RULES.px || Math.abs(fh! - ch!) > AUTO_RULES.px) return `its size differs (${fw}×${fh} → ${cw}×${ch})`;
      }
      const colour = /colour: Figma (#[0-9a-f]{3,8}), Storybook (#[0-9a-f]{3,8})/i.exec(f.actual ?? '');
      if (colour) {
        const gap = colourGap(colour[1], colour[2]);
        if (gap === undefined || gap > AUTO_RULES.channel) return `a colour differs (${colour[1]} → ${colour[2]})`;
      }
      return undefined;
    }
    case 'structure': return 'a layer is missing or extra';
    case 'tokens': return 'it uses a fixed value where Figma binds a variable';
    case 'flexible': return 'it does not grow like the design';
    case 'behaviour': return 'a story test fails';
    case 'a11y': return 'an accessibility check fails';
    default: return `${f.dimension} differences always go to a person`;
  }
}

export interface AutoDecision {
  key: string;
  component: string;
  verdict: Verdict;
  /** The open differences of the variant. */
  findings: Finding[];
  /** Accepted by the AI alone, or why a person has to look (undefined when accepted). */
  person?: string;
}

/** For each variant with a current verdict: accepted by the AI alone, or left to a person, and why. */
export function autoDecisions(open: Finding[], verdicts: Record<string, Verdict>): AutoDecision[] {
  const by = new Map<string, Finding[]>();
  for (const f of open) if (f.status === 'open') (by.get(groupKey(f)) ?? by.set(groupKey(f), []).get(groupKey(f))!).push(f);
  const out: AutoDecision[] = [];
  for (const [key, v] of Object.entries(verdicts)) {
    const fs = by.get(key);
    if (!fs?.length) continue;
    const base = { key, component: fs[0]!.component, verdict: v, findings: fs };
    if (v.verdict !== 'accept') { out.push({ ...base, person: v.verdict === 'fix-figma' ? 'the AI says the design should change' : 'the AI says the code should change' }); continue; }
    if (v.confidence < AUTO_RULES.confidence) { out.push({ ...base, person: `the AI is only ${Math.round(v.confidence * 100)}% sure` }); continue; }
    const big = fs.map(bigDifference).find(Boolean);
    out.push(big ? { ...base, person: big } : base);
  }
  return out;
}

/** Writes the AI's approvals into the decisions file (as a person's would be); returns how many differences it accepted. */
export function applyAutoAccept(d: DecisionsFile, decisions: AutoDecision[], setOf: (f: Finding) => string | undefined, date: string): number {
  let n = 0;
  for (const x of decisions) {
    if (x.person) continue;
    for (const f of x.findings) {
      const set = setOf(f);
      if (!set) continue;
      const sf = ((d.fixes ??= {})[set] ??= {});
      const accepted = (sf.accepted ??= []);
      if (accepted.some((a) => a.finding === f.id)) continue;
      const entry: AcceptedFinding = {
        finding: f.id,
        reason: `Accepted by AI (small difference, ${Math.round(x.verdict.confidence * 100)}% sure): ${x.verdict.reason}`.slice(0, 500),
        summary: `${f.component}${f.variant ? ` › ${f.variant}` : ''}${f.layer ? ` › ${f.layer}` : ''}: ${f.property}${f.expected ? ` ${f.expected}` : ''}${f.actual ? ` → ${f.actual}` : ''}`,
        by: `${x.verdict.by} (auto)`,
        date,
      };
      accepted.push(entry);
      n++;
    }
  }
  return n;
}
