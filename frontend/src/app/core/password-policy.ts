/**
 * Password policy, mirrored from the backend (`app/models/password_policy.py`).
 *
 * The rules are shown live while the user types; the backend enforces them.
 */

export const PASSWORD_MIN_LENGTH = 12;

export interface PasswordRule {
  readonly id: string;
  readonly label: string;
  readonly test: (password: string) => boolean;
}

export const PASSWORD_RULES: readonly PasswordRule[] = [
  {
    id: 'length',
    label: `At least ${PASSWORD_MIN_LENGTH} characters`,
    test: (p) => p.length >= PASSWORD_MIN_LENGTH,
  },
  { id: 'lower', label: 'A lowercase letter', test: (p) => /\p{Ll}/u.test(p) },
  { id: 'upper', label: 'An uppercase letter', test: (p) => /\p{Lu}/u.test(p) },
  { id: 'digit', label: 'A digit', test: (p) => /\p{Nd}/u.test(p) },
  {
    id: 'special',
    label: 'A special character',
    test: (p) => /[^\p{L}\p{N}]/u.test(p),
  },
];

/** Return an error message for `password`, or `null` when it meets the policy. */
export function passwordPolicyError(password: string): string | null {
  const missing = PASSWORD_RULES.filter((rule) => !rule.test(password));
  if (missing.length === 0) {
    return null;
  }
  return `The password does not meet the policy: ${missing
    .map((rule) => rule.label.toLowerCase())
    .join(', ')}.`;
}
