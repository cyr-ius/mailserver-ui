import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { TableSort } from '../table-sort';

/**
 * Clickable label of a sortable column. Put it inside the `<th>`, which keeps
 * its own `aria-sort`: `<th [attr.aria-sort]="sort.aria('name')">`.
 */
@Component({
  selector: 'app-sort-header',
  templateUrl: './sort-header.html',
  styleUrl: './sort-header.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SortHeader<C extends string> {
  readonly sort = input.required<TableSort<C>>();
  readonly column = input.required<C>();
}
