import { Pipe, PipeTransform, inject } from '@angular/core';

import { I18nService, Message, MessageParams } from './i18n.service';
import { MessageKey } from './messages';

/**
 * Translate a message key in a template: `{{ 'layout.dashboard' | t }}`, with parameters
 * `{{ 'users.created' | t: { name: username } }}`, or a Message kept by the component.
 *
 * Impure so that it runs again when the language changes (the key and parameters do not).
 */
@Pipe({ name: 't', pure: false })
export class TranslatePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(message: MessageKey | Message, params?: MessageParams): string {
    return this.i18n.translate(message, params);
  }
}

/**
 * Translate the message of a Signal Forms validation error: `{{ field().errors()[0].message |
 * tField }}`. The forms type it as a string; validators set it with fieldMessage, so it holds a
 * message key.
 */
@Pipe({ name: 'tField', pure: false })
export class TranslateFieldPipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(message: string | undefined): string {
    return message ? this.i18n.translate(message as MessageKey) : '';
  }
}
