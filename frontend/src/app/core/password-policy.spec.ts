import { msg } from './i18n/i18n.service';
import { PASSWORD_RULES, passwordPolicyError } from './password-policy';

describe('passwordPolicyError', () => {
  it('accepts a password meeting every rule', () => {
    expect(passwordPolicyError('Correct-Horse-9-Battery')).toBeNull();
  });

  it.each([
    ['Short-9-Pwd', 'length'],
    ['no-uppercase-9-here', 'upper'],
    ['NO-LOWERCASE-9-HERE', 'lower'],
    ['No-Digit-In-Here', 'digit'],
    ['NoSpecialChar9Here', 'special'],
  ])('rejects %s for breaking the %s rule', (password, id) => {
    expect(passwordPolicyError(password)).toEqual(msg('common.passwordPolicy'));
    const broken = PASSWORD_RULES.filter(rule => !rule.test(password)).map(rule => rule.id);
    expect(broken).toEqual([id]);
  });
});
