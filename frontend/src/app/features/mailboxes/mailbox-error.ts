import { HttpErrorResponse } from '@angular/common/http';

import { Message, msg } from '../../core/i18n/i18n.service';

/** Quota written as a number and a unit, e.g. `5G`. */
export const QUOTA_PATTERN = /^\d+[KMGT]$/;

/** Message shown for a failed mailbox API call. */
export function mailboxErrorMessage(err: unknown): Message {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 409) {
      return msg('mailboxes.addressInUse');
    }
    if (err.status === 404) {
      return msg('mailboxes.notFound');
    }
    if (err.status === 400) {
      return msg('mailboxes.badRequest');
    }
    if (err.status === 422) {
      return msg('mailboxes.invalidInput');
    }
  }
  return msg('common.somethingWentWrong');
}
