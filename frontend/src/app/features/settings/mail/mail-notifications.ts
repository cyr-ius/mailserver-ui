import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FieldTree, FormField } from '@angular/forms/signals';

import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { LockedFields } from '../../../core/settings.models';
import { MailForm } from './mail-form';

/** Notification switches section of the mail connector form. */
@Component({
  selector: 'app-mail-notifications',
  imports: [FormField, TranslatePipe],
  templateUrl: './mail-notifications.html',
  styleUrl: './mail-notifications.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MailNotifications {
  readonly form = input.required<FieldTree<MailForm>>();
  /** Fields set by an environment variable, read-only here. */
  readonly locked = input.required<LockedFields>();

  /** The environment variable that sets ``field``, if one does. */
  protected lockedBy(field: keyof MailForm): string | undefined {
    return this.locked()[field];
  }
}
