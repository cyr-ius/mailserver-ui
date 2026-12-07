import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormField } from '@angular/forms/signals';

import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { eventValue } from '../../shared/event-value';
import { FieldError } from '../../shared/field-error/field-error';
import { Fail2banStore } from './fail2ban.store';

/** "Policy" tab: ban policy form and the raw daemon configuration. */
@Component({
  selector: 'app-fail2ban-policy',
  imports: [FieldError, FormField, TranslatePipe],
  templateUrl: './fail2ban-policy.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Fail2banPolicy {
  protected readonly store = inject(Fail2banStore);
  protected readonly eventValue = eventValue;
}
