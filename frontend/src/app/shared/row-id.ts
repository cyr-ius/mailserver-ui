/** A row of an editable list, with an id that stays the same while the row is edited. */
export type Keyed<T> = T & { readonly rowId: number };

let nextRowId = 0;

/**
 * Give an item a row id, for `@for (row of rows(); track row.rowId)`.
 *
 * Rows are replaced on every keystroke (`{ ...row, key }`): tracking them by
 * identity would rebuild the input being typed in, and tracking them by
 * `$index` would mix up the rows after a deletion.
 */
export function withRowId<T extends object>(item: T): Keyed<T> {
  return { ...item, rowId: nextRowId++ };
}

/** Give every item of a list its row id. */
export function withRowIds<T extends object>(items: readonly T[]): Keyed<T>[] {
  return items.map(item => withRowId(item));
}

/** Drop the row id before an item is sent to the API. */
export function withoutRowId<T extends object>(row: Keyed<T>): T {
  const { rowId: _rowId, ...item } = row;
  return item as unknown as T;
}
