import { HttpErrorResponse } from '@angular/common/http';

import { msg } from '../../core/i18n/i18n.service';
import { mailserverErrorMessage, parseTargets } from './mailserver.utils';

describe('mailserver helpers', () => {
  it('splits a destination list into clean addresses', () => {
    expect(parseTargets(' a@x.example, ,b@x.example ,')).toEqual(['a@x.example', 'b@x.example']);
  });

  it.each([
    [409, 'common.entryExists'],
    [404, 'common.entryGone'],
    [502, 'common.containerUnreachable'],
    [500, 'common.somethingWentWrong'],
  ] as const)('explains an HTTP %i', (status, expected) => {
    expect(mailserverErrorMessage(new HttpErrorResponse({ status }))).toEqual(msg(expected));
  });

  it('gives a neutral message for anything that is not an HTTP error', () => {
    expect(mailserverErrorMessage(new Error('boom'))).toEqual(msg('common.somethingWentWrong'));
  });
});
