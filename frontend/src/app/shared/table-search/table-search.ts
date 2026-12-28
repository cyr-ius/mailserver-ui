import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

import { SearchInput } from '../search-input/search-input';

/**
 * Toolbar above a collection table: a search field, the filters projected by
 * the page (`<select>` elements), and the count of rows shown.
 */
@Component({
  selector: 'app-table-search',
  imports: [SearchInput],
  templateUrl: './table-search.html',
  styleUrl: './table-search.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-block' },
})
export class TableSearch {
  /** Text typed in the search field. */
  readonly query = model('');
  /** Accessible name of the search field, e.g. "Search mailboxes". */
  readonly label = input.required<string>();
  /** Rows left after search and filters. */
  readonly shown = input.required<number>();
  /** Rows before search and filters. */
  readonly total = input.required<number>();
}
