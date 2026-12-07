import { withRowId, withRowIds, withoutRowId } from './row-id';

describe('row ids', () => {
  it('gives every row its own id, kept when the row is copied for an edit', () => {
    const [a, b] = withRowIds([{ name: 'a' }, { name: 'b' }]);
    expect(a.rowId).not.toBe(b.rowId);
    expect({ ...a, name: 'changed' }.rowId).toBe(a.rowId);
  });

  it('drops the id before the row is sent to the API', () => {
    expect(withoutRowId(withRowId({ name: 'a' }))).toEqual({ name: 'a' });
  });
});
