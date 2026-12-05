import { WritableSignal, signal } from '@angular/core';

/** Direction a sortable column is ordered in. */
export type SortDirection = 'asc' | 'desc';

/** Compare two rows on a column, ascending. */
export type Comparator<C extends string, T> = (column: C, a: T, b: T) => number;

/** Where a table's sort is remembered; one entry per table. */
const STORAGE_PREFIX = 'mailserver-ui-sort-';

/** How a table is sorted when it first shows, and where its sort is remembered. */
export interface TableSortOptions<C extends string> {
  /** Names the table in browser storage; unique across the application. */
  readonly key: string;
  /** Every sortable column, so a stale stored value is ignored. */
  readonly columns: readonly C[];
  /** Column sorted on first display: its header shows the arrow from the start. */
  readonly column: C;
  readonly direction?: SortDirection;
}

/**
 * Sort state for a table whose columns are named by `C`. The table always has a
 * sorted column, starting on the default one. Clicking the sorted column flips
 * its direction; clicking another sorts on it ascending. The choice is kept in
 * browser storage, so the table comes back sorted the same way.
 */
export class TableSort<C extends string> {
  readonly column: WritableSignal<C>;
  readonly direction: WritableSignal<SortDirection>;
  private readonly options: TableSortOptions<C>;

  constructor(options: TableSortOptions<C>) {
    this.options = options;
    this.column = signal(options.column);
    this.direction = signal(options.direction ?? 'asc');
    this.restore();
  }

  /** Sort on a column, or flip the direction when it is already the sorted one. */
  toggle(column: C): void {
    if (this.column() === column) {
      this.direction.update((direction) => (direction === 'asc' ? 'desc' : 'asc'));
    } else {
      this.column.set(column);
      this.direction.set('asc');
    }
    this.persist();
  }

  /** Sorting is stable, so rows sharing a value keep their original order. */
  apply<T>(rows: readonly T[], compare: Comparator<C, T>): T[] {
    const column = this.column();
    const direction = this.direction() === 'asc' ? 1 : -1;
    return rows.slice().sort((a, b) => direction * compare(column, a, b));
  }

  /** Bootstrap icon classes for a column header. */
  icon(column: C): string {
    if (this.column() !== column) {
      return 'bi bi-arrow-down-up opacity-50';
    }
    return this.direction() === 'asc' ? 'bi bi-sort-down-alt' : 'bi bi-sort-up-alt';
  }

  /** `aria-sort` value for a column header. */
  aria(column: C): 'ascending' | 'descending' | 'none' {
    if (this.column() !== column) {
      return 'none';
    }
    return this.direction() === 'asc' ? 'ascending' : 'descending';
  }

  private get storageKey(): string {
    return STORAGE_PREFIX + this.options.key;
  }

  private restore(): void {
    try {
      const raw = globalThis.localStorage?.getItem(this.storageKey);
      if (!raw) {
        return;
      }
      const stored: unknown = JSON.parse(raw);
      if (typeof stored !== 'object' || stored === null) {
        return;
      }
      const { column, direction } = stored as { column?: unknown; direction?: unknown };
      const known = this.options.columns.find((candidate) => candidate === column);
      if (known && (direction === 'asc' || direction === 'desc')) {
        this.column.set(known);
        this.direction.set(direction);
      }
    } catch {
      // Unreadable storage: the default sort applies.
    }
  }

  private persist(): void {
    try {
      globalThis.localStorage?.setItem(
        this.storageKey,
        JSON.stringify({ column: this.column(), direction: this.direction() }),
      );
    } catch {
      // The sort still applies for the current page.
    }
  }
}

/** Text order that reads numbers as numbers ("item2" before "item10"), case ignored. */
export function compareText(a: string | null | undefined, b: string | null | undefined): number {
  return (a ?? '').localeCompare(b ?? '', undefined, { numeric: true, sensitivity: 'base' });
}

/** Order of two optional values; a missing one sorts last in ascending order. */
export function compareNullable<T>(
  a: T | null | undefined,
  b: T | null | undefined,
  compare: (a: T, b: T) => number,
): number {
  if (a == null || b == null) {
    return a == null ? (b == null ? 0 : 1) : -1;
  }
  return compare(a, b);
}

/** Order of two ISO dates; a missing date sorts last in ascending order. */
export function compareDates(a: string | null | undefined, b: string | null | undefined): number {
  return compareNullable(a, b, (x, y) => Date.parse(x) - Date.parse(y));
}

/** Whether any of the values contains the query, case ignored. An empty query matches. */
export function matchesQuery(
  query: string,
  ...values: (string | number | boolean | null | undefined)[]
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return true;
  }
  return values.some((value) => value != null && String(value).toLowerCase().includes(needle));
}
