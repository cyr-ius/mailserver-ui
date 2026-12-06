import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FieldState } from '@angular/forms/signals';

import { TranslateFieldPipe } from '../../core/i18n/translate.pipe';

/**
 * Validation error of one Signal Forms field, shown under it once the field was touched.
 *
 * The host is the Bootstrap `invalid-feedback` element and carries `errorId`: the field points
 * at it with `aria-describedby`, so assistive technologies read the error with the field.
 *
 * ```html
 * <input id="name" [formField]="form.name" aria-describedby="name-error"
 *        [class.is-invalid]="form.name().touched() && form.name().invalid()" />
 * <app-field-error errorId="name-error" [field]="form.name()" />
 * ```
 */
@Component({
  selector: 'app-field-error',
  imports: [TranslateFieldPipe],
  templateUrl: './field-error.html',
  styleUrl: './field-error.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'invalid-feedback',
    '[id]': 'errorId()',
    '[class.d-block]': 'shown()',
    'aria-live': 'polite',
  },
})
export class FieldError {
  /** State of the field, e.g. `form.name()`. */
  readonly field = input.required<FieldState<unknown>>();
  /** Id of this element, referenced by the field's `aria-describedby`. */
  readonly errorId = input.required<string>();

  protected readonly shown = computed(
    () => this.field().touched() && this.field().errors().length > 0
  );
  protected readonly message = computed(() => this.field().errors()[0]?.message);
}
