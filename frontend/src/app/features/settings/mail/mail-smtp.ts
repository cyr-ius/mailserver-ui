import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FieldTree, FormField } from '@angular/forms/signals';

import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { LockedFields } from '../../../core/settings.models';
import { FieldError } from '../../../shared/field-error/field-error';
import { MailForm } from './mail-form';

/** SMTP server section of the mail connector form. */
@Component({
  selector: 'app-mail-smtp',
  imports: [FormField, TranslatePipe, FieldError],
  templateUrl: './mail-smtp.html',
  styleUrl: './mail-smtp.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MailSmtp {
  readonly form = input.required<FieldTree<MailForm>>();
  /** Fields set by an environment variable, read-only here. */
  readonly locked = input.required<LockedFields>();

  /** The environment variable that sets ``field``, if one does. */
  protected lockedBy(field: keyof MailForm): string | undefined {
    return this.locked()[field];
  }

  /** Whether an SMTP password is already stored (drives the placeholder). */
  readonly passwordStored = input.required<boolean>();
  readonly tlsMode = input.required<'starttls' | 'ssl' | 'none'>();
  readonly tlsModeChange = output<'starttls' | 'ssl' | 'none'>();
}
