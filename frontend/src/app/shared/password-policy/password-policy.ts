import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { PASSWORD_RULES } from '../../core/password-policy';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

/**
 * Live checklist of the password policy, one compact chip per rule, plus whether the confirmation matches.
 *
 * Placed under a new-password field and referenced by its `aria-describedby`
 * (through `id`), so assistive technologies read the rules with the field.
 */
@Component({
  selector: 'app-password-policy',
  imports: [TranslatePipe],
  templateUrl: './password-policy.html',
  styleUrl: './password-policy.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-block' },
})
export class PasswordPolicy {
  /** Id of the rule list, for the field's `aria-describedby`. */
  readonly id = input.required<string>();
  readonly password = input.required<string>();
  /** The confirmation typed so far; nothing is shown while it is empty. */
  readonly confirm = input<string>('');

  protected readonly rules = computed(() => {
    const password = this.password();
    return PASSWORD_RULES.map(rule => ({ ...rule, met: rule.test(password) }));
  });

  protected readonly confirmState = computed<'empty' | 'match' | 'mismatch'>(() => {
    const confirm = this.confirm();
    if (!confirm) {
      return 'empty';
    }
    return confirm === this.password() ? 'match' : 'mismatch';
  });
}
