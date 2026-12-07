import { describe, expect, it } from 'vitest';

import { addLessons, decide, mergeProposal, MAX_LESSONS, relevantLessons, validateDecisions, type DecisionsFile, type Lesson } from '../src/decisions/decisions.ts';

const ctx = { set: 'Chip', by: 'Sam', date: '2026-12-07' };
const proposal = () => ({ status: 'proposed' as const, props: { 'Has Icon': { name: 'hasIcon', description: 'Controls the visibility of the icon element.' }, Size: { name: 'size' } } });

describe('learning from reviews', () => {
  it('keeps what the AI proposed, and turns a person\'s edit into a lesson when they accept', () => {
    const file: DecisionsFile = { version: 1, sets: {} };
    mergeProposal(file, 'Chip', proposal());
    const chip = file.sets.Chip!;
    expect(chip.props!['Has Icon']!.ai).toEqual({ name: 'hasIcon', description: 'Controls the visibility of the icon element.' });
    // The person renames the prop and shortens the description before accepting.
    chip.props!['Has Icon']!.name = 'showIcon';
    chip.props!['Has Icon']!.description = 'Shows the icon.';
    const lessons = decide(chip, 'accept', ctx);
    expect(lessons).toEqual([
      { set: 'Chip', figma: 'Has Icon', field: 'name', ai: 'hasIcon', person: 'showIcon', verdict: 'edited', by: 'Sam', date: '2026-12-07' },
      { set: 'Chip', figma: 'Has Icon', field: 'description', ai: 'Controls the visibility of the icon element.', person: 'Shows the icon.', verdict: 'edited', by: 'Sam', date: '2026-12-07' },
    ]);
    // Accepted as proposed: no lesson. Decided entries keep no AI original.
    expect(chip.props!.Size!.ai).toBeUndefined();
    expect(chip.props!['Has Icon']!.ai).toBeUndefined();
    addLessons(file, lessons);
    expect(validateDecisions(file)).toEqual([]);
  });

  it('turns a rejection into a lesson, for a proposed set and for a revision of an accepted one', () => {
    const file: DecisionsFile = { version: 1, sets: {} };
    mergeProposal(file, 'Chip', proposal());
    expect(decide(file.sets.Chip!, 'reject', ctx).map((l) => [l.figma, l.field, l.verdict, l.person])).toEqual([
      ['Has Icon', 'name', 'rejected', undefined], ['Has Icon', 'description', 'rejected', undefined], ['Size', 'name', 'rejected', undefined],
    ]);
    const accepted: DecisionsFile = { version: 1, sets: { Chip: { status: 'accepted', props: { Size: { name: 'size' } } } } };
    mergeProposal(accepted, 'Chip', { status: 'proposed', props: { Size: { name: 'chipSize' } } });
    expect(decide(accepted.sets.Chip!, 'reject', ctx)).toEqual([{ set: 'Chip', figma: 'Size', field: 'name', ai: 'chipSize', verdict: 'rejected', by: 'Sam', date: '2026-12-07' }]);
    expect(accepted.sets.Chip!.props!.Size).toEqual({ name: 'size' });
  });

  it('keeps the most recent lessons without repeats, and picks the ones for the same properties first', () => {
    const file: DecisionsFile = { version: 1, sets: {} };
    const l = (figma: string, i: number): Lesson => ({ set: 'S', figma, field: 'name', ai: `a${i}`, person: `p${i}`, verdict: 'edited', date: '2026-12-07' });
    addLessons(file, Array.from({ length: MAX_LESSONS + 5 }, (_, i) => l('Other', i)));
    addLessons(file, [l('Size', 1)]);
    addLessons(file, [l('Size', 1)]);
    expect(file.lessons).toHaveLength(MAX_LESSONS);
    expect(file.lessons!.filter((x) => x.figma === 'Size')).toHaveLength(1);
    const picked = relevantLessons(file.lessons, ['size'], 3);
    expect(picked.map((x) => [x.figma, x.ai])).toEqual([['Size', 'a1'], ['Other', `a${MAX_LESSONS + 4}`], ['Other', `a${MAX_LESSONS + 3}`]]);
    expect(validateDecisions({ version: 1, sets: {}, lessons: [{ set: 'S' }] }).map((p) => p.message)).toEqual(['lessons[0]: needs set, figma, field (name or description), ai and verdict (edited or rejected).']);
  });
});
