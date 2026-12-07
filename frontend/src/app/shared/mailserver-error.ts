import { HttpErrorResponse } from '@angular/common/http';

import { Message, msg } from '../core/i18n/i18n.service';

/** Turn a failed mailserver API call into a message the tabs can display as-is. */
export function mailserverErrorMessage(err: unknown): Message {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 409) {
      return msg('common.entryExists');
    }
    if (err.status === 404) {
      return msg('common.entryGone');
    }
    if (err.status === 400) {
      return msg('common.invalidRequest');
    }
    if (err.status === 422) {
      return msg('common.invalidInput');
    }
    if (err.status === 502) {
      return msg('common.containerUnreachable');
    }
  }
  return msg('common.somethingWentWrong');
}
