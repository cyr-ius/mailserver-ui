import { HttpErrorResponse } from '@angular/common/http';

import { mailserverErrorMessage, parseTargets } from './mailserver.utils';

describe('mailserver helpers', () => {
  it('splits a destination list into clean addresses', () => {
    expect(parseTargets(' a@x.example, ,b@x.example ,')).toEqual(['a@x.example', 'b@x.example']);
  });

  it.each([
    [409, 'already exists'],
    [404, 'no longer exists'],
    [502, 'could not be reached'],
    [500, 'Something went wrong'],
  ])('explains an HTTP %i', (status, expected) => {
    expect(mailserverErrorMessage(new HttpErrorResponse({ status }))).toContain(expected);
  });

  it('gives a neutral message for anything that is not an HTTP error', () => {
    expect(mailserverErrorMessage(new Error('boom'))).toBe(
      'Something went wrong. Please try again.'
    );
  });
});
