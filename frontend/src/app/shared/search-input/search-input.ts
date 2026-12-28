import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  model,
  viewChild,
} from '@angular/core';

import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { eventValue } from '../event-value';

/** Search field with its icon, and a cross on the right that clears the text typed. */
@Component({
  selector: 'app-search-input',
  imports: [TranslatePipe],
  templateUrl: './search-input.html',
  styleUrl: './search-input.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-block position-relative' },
})
export class SearchInput {
  /** Text typed in the field. */
  readonly query = model('');
  readonly placeholder = input('');
  /** Accessible name; leave it out when a `<label>` targets `inputId`. */
  readonly label = input<string>();
  /** Id of the inner field, for an external `<label for>`. */
  readonly inputId = input<string>();

  protected readonly eventValue = eventValue;
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  /** The cross disappears once clicked: give the focus back to the field. */
  protected clear(): void {
    this.query.set('');
    this.field().nativeElement.focus();
  }
}
