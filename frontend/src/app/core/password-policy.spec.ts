import { passwordPolicyError } from './password-policy';

describe('passwordPolicyError', () => {
  it('accepts a password meeting every rule', () => {
    expect(passwordPolicyError('Correct-Horse-9-Battery')).toBeNull();
  });

  it.each([
    ['Short-9-Pwd', 'at least 12 characters'],
    ['no-uppercase-9-here', 'an uppercase letter'],
    ['NO-LOWERCASE-9-HERE', 'a lowercase letter'],
    ['No-Digit-In-Here', 'a digit'],
    ['NoSpecialChar9Here', 'a special character'],
  ])('rejects %s for lacking %s', (password, rule) => {
    expect(passwordPolicyError(password)).toContain(rule);
  });
});
