import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { ExportReader } from '../src/figma/export.ts';
import { groupComponents, isWebsiteKey, siteExport, type SiteElement, type SiteStyle } from '../src/website/build.ts';
import { drupalReachable } from '../src/studio/project.ts';

const style = (o: Partial<SiteStyle> = {}): SiteStyle => ({
  bg: 'rgba(0, 0, 0, 0)', color: 'rgb(17, 24, 39)', borderColor: 'rgb(0, 0, 0)', border: [0, 0, 0, 0], radius: 8, padding: [10, 20, 10, 20],
  fontFamily: 'Inter, sans-serif', fontSize: 14, fontWeight: 600, lineHeight: 20, letterSpacing: 0, textTransform: 'none', textDecoration: 'none',
  gap: 8, direction: 'row', align: 'center', justify: 'center', shadow: 'none', ...o,
});
const el = (kind: SiteElement['kind'], text: string, s: Partial<SiteStyle>, h = 40, page = 'https://acme.test/'): SiteElement => ({
  kind, page, text, w: 120, h, style: style(s), parts: [{ type: 'text', text, w: 80, h: 20 }], shot: Buffer.from('png'),
});
const BLUE = { bg: 'rgb(37, 99, 235)', color: 'rgb(255, 255, 255)' };
const GREY = { bg: 'rgb(229, 231, 235)' };
const OUTLINE = { borderColor: 'rgb(37, 99, 235)', border: [1, 1, 1, 1] as [number, number, number, number], color: 'rgb(37, 99, 235)' };
const RED = { bg: 'rgb(220, 38, 38)', color: 'rgb(255, 255, 255)' };

const site = (elements: SiteElement[]) => ({ url: 'https://acme.test/', title: 'Acme', pages: ['https://acme.test/', 'https://acme.test/about'], elements, body: { bg: 'rgb(255, 255, 255)', color: 'rgb(17, 24, 39)', fontFamily: 'Inter' } });

describe('website → components', () => {
  it('names the looks (most used fill first) and the sizes, one variant per look and size', () => {
    const [button] = groupComponents([
      el('button', 'Go', BLUE), el('button', 'Go', BLUE), el('button', 'Save', BLUE, 32),
      el('button', 'More', GREY), el('button', 'Contact', OUTLINE), el('button', 'Delete', RED),
    ]);
    expect(button!.name).toBe('Button');
    expect(button!.variants.map((v) => v.props)).toEqual(expect.arrayContaining([
      { Variant: 'Primary', Size: 'Large' }, { Variant: 'Primary', Size: 'Small' }, { Variant: 'Secondary', Size: 'Large' }, { Variant: 'Outline', Size: 'Large' }, { Variant: 'Danger', Size: 'Large' },
    ]));
    expect(button!.variants[0]!.count).toBe(2);
  });

  it('cards need to repeat; a single look has no Variant axis', () => {
    expect(groupComponents([el('card', 'One', { bg: 'rgb(255,255,255)' }, 200)])).toEqual([]);
    const [badge] = groupComponents([el('badge', 'New', GREY, 20), el('badge', 'Beta', GREY, 20)]);
    expect(badge!.variants).toHaveLength(1);
    expect(badge!.variants[0]!.props).toEqual({});
  });

  it('writes an export ds-sync reads like the plugin\'s: component sets, variables bound to the paints, screenshots as renders', async () => {
    const r = siteExport(site([el('button', 'Go', BLUE), el('button', 'More', GREY), el('input', '', { bg: 'rgb(255,255,255)', ...OUTLINE }, 38), el('link', 'About', { color: 'rgb(37, 99, 235)' }, 20)]), { exportedAt: '2026-12-10T00:00:00Z' });
    const file = join(mkdtempSync(join(tmpdir(), 'ds-site-')), 'figma-export.zip');
    writeFileSync(file, r.zip);
    const reader = new ExportReader(file);
    expect(isWebsiteKey(reader.manifest.fileKey)).toBe(true);
    expect(reader.manifest.fileKey).toBe('website-acme.test');
    expect(reader.manifest.website).toEqual({ url: 'https://acme.test/', pages: ['https://acme.test/', 'https://acme.test/about'] });
    expect(Object.values(reader.manifest.componentSets).map((s) => s.name)).toEqual(['Button', 'Link', 'Text field']);
    expect(reader.manifest.renders.png.ids).toHaveLength(4);
    const doc = await reader.file(reader.manifest.fileKey, 10);
    const button = doc.document.children![0]!.children![0]!;
    expect(button.type).toBe('COMPONENT_SET');
    expect(button.componentPropertyDefinitions?.Variant).toMatchObject({ type: 'VARIANT', variantOptions: ['Primary', 'Secondary'] });
    const primary = button.children![0]!;
    expect(primary.name).toBe('Variant=Primary');
    expect(primary.fills![0]!.boundVariables?.color?.id).toBe('VariableID:color/primary');
    expect(primary.children![0]).toMatchObject({ type: 'TEXT', characters: 'Go' });
    expect(primary.children![0]!.componentPropertyReferences?.characters).toMatch(/^Label#/);
    const vars = await reader.localVariables();
    expect(Object.values(vars.meta.variables).map((v) => v.name)).toEqual(expect.arrayContaining(['color/primary', 'color/text', 'color/surface', 'radius/default']));
    expect(r.summary).toMatch(/^3 components \(4 variants\)/);
  });
});

describe('Drupal: is the site there?', () => {
  it('says plainly when nothing answers', async () => {
    await expect(drupalReachable('http://127.0.0.1:9')).rejects.toThrow(/Nothing answers at http:\/\/127\.0\.0\.1:9\. Start the Drupal site first/);
  });
});
