/**
 * Password policy, mirrored from the backend (`app/models/password_policy.py`).
 *
 * The rules are shown live while the user types; the backend enforces them.
 */

import { Message, msg } from './i18n/i18n.service';

export const PASSWORD_MIN_LENGTH = 12;

export interface PasswordRule {
  readonly id: string;
  /** Symbol of the rule in the compact checklist, the same in every language. */
  readonly symbol: string;
  readonly label: Message;
  readonly test: (password: string) => boolean;
}

export const PASSWORD_RULES: readonly PasswordRule[] = [
  {
    id: 'length',
    symbol: `${PASSWORD_MIN_LENGTH}+`,
    label: msg('common.ruleLength', { count: PASSWORD_MIN_LENGTH }),
    test: p => p.length >= PASSWORD_MIN_LENGTH,
  },
  { id: 'lower', symbol: 'a-z', label: msg('common.ruleLower'), test: p => /\p{Ll}/u.test(p) },
  { id: 'upper', symbol: 'A-Z', label: msg('common.ruleUpper'), test: p => /\p{Lu}/u.test(p) },
  { id: 'digit', symbol: '0-9', label: msg('common.ruleDigit'), test: p => /\p{Nd}/u.test(p) },
  {
    id: 'special',
    symbol: '#?!',
    label: msg('common.ruleSpecial'),
    test: p => /[^\p{L}\p{N}]/u.test(p),
  },
];

/**
 * Return an error message for `password`, or `null` when it meets the policy. The rules not
 * met are those left unchecked in the live checklist shown under the field.
 */
export function passwordPolicyError(password: string): Message | null {
  return PASSWORD_RULES.every(rule => rule.test(password)) ? null : msg('common.passwordPolicy');
}
