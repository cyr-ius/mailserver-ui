import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FieldTree, FormField } from '@angular/forms/signals';

import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { LockedFields } from '../../../core/settings.models';
import { FieldError } from '../../../shared/field-error/field-error';
import { MailForm } from './mail-form';

/** Sender and recipients section of the mail connector form. */
@Component({
  selector: 'app-mail-messages',
  imports: [FormField, TranslatePipe, FieldError],
  templateUrl: './mail-messages.html',
  styleUrl: './mail-messages.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MailMessages {
  readonly form = input.required<FieldTree<MailForm>>();
  /** Fields set by an environment variable, read-only here. */
  readonly locked = input.required<LockedFields>();

  /** The environment variable that sets ``field``, if one does. */
  protected lockedBy(field: keyof MailForm): string | undefined {
    return this.locked()[field];
  }
}
