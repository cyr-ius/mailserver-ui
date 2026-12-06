import { TableSort, matchesQuery } from './table-sort';

type Column = 'name' | 'size';

const rows = [
  { name: 'item10', size: 1 },
  { name: 'item2', size: 3 },
];

const compare = (column: Column, a: (typeof rows)[number], b: (typeof rows)[number]) =>
  column === 'name' ? a.name.localeCompare(b.name, undefined, { numeric: true }) : a.size - b.size;

const create = () =>
  new TableSort<Column>({ key: 'spec', columns: ['name', 'size'], column: 'name' });

describe('TableSort', () => {
  beforeEach(() => localStorage.clear());

  it('sorts on the default column from the start, with its arrow shown', () => {
    const sort = create();

    expect(sort.apply(rows, compare).map((row) => row.name)).toEqual(['item2', 'item10']);
    expect(sort.aria('name')).toBe('ascending');
    expect(sort.aria('size')).toBe('none');
  });

  it('flips the sorted column and remembers the choice for the next visit', () => {
    const sort = create();
    sort.toggle('size');
    sort.toggle('size');

    const restored = create();
    expect([restored.column(), restored.direction()]).toEqual(['size', 'desc']);
    expect(restored.apply(rows, compare).map((row) => row.size)).toEqual([3, 1]);
  });

  it('ignores a stored column the table no longer has', () => {
    localStorage.setItem(
      'mailserver-ui-sort-spec',
      JSON.stringify({ column: 'gone', direction: 'desc' }),
    );

    expect(create().column()).toBe('name');
  });
});

describe('matchesQuery', () => {
  it('matches any value, case ignored, and everything for an empty query', () => {
    expect(matchesQuery('ALICE', 'bob', 'alice@example.com')).toBe(true);
    expect(matchesQuery('carol', 'bob', null)).toBe(false);
    expect(matchesQuery('  ', 'bob')).toBe(true);
  });
});
