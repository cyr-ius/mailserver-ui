import { HttpErrorResponse } from '@angular/common/http';

import { QUOTA_PATTERN, mailboxErrorMessage } from './mailbox-error';

describe('mailboxErrorMessage', () => {
  it('maps the HTTP statuses the mailbox API answers with to a specific message', () => {
    const keyOf = (status: number) =>
      (mailboxErrorMessage(new HttpErrorResponse({ status })) as { key: string }).key;

    expect(keyOf(409)).toBe('mailboxes.addressInUse');
    expect(keyOf(404)).toBe('mailboxes.notFound');
    expect(keyOf(400)).toBe('mailboxes.badRequest');
    expect(keyOf(422)).toBe('mailboxes.invalidInput');
    expect(keyOf(500)).toBe('common.somethingWentWrong');
  });

  it('falls back to a neutral message for anything else', () => {
    expect((mailboxErrorMessage(new Error('boom')) as { key: string }).key).toBe(
      'common.somethingWentWrong'
    );
  });

  it('accepts a quota written as a number and a unit only', () => {
    expect(QUOTA_PATTERN.test('5G')).toBe(true);
    expect(QUOTA_PATTERN.test('500M')).toBe(true);
    expect(QUOTA_PATTERN.test('5GB')).toBe(false);
    expect(QUOTA_PATTERN.test('G')).toBe(false);
  });
});
