import { describeAudit, plural } from '../src/lib/format';

test('a create entry stored without changes still describes', () => {
  const entry = { _id: 'a1', actor: { _id: 'n1', name: 'Ana Santos', title: 'Nurse' }, action: 'create', at: '2026-12-07T02:55:00Z' };
  expect(describeAudit(entry as never)).toContain('Created by Nurse Ana Santos');
});

describe('plural', () => {
  it('uses the singular only for exactly one', () => {
    expect(plural(1, 'visit')).toBe('1 visit');
    expect(plural(0, 'visit')).toBe('0 visits');
    expect(plural(1284, 'visit')).toBe('1,284 visits');
  });
});
