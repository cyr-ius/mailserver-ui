import { ChangeDetectionStrategy, Component, input, model, output } from '@angular/core';

import { Message } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { eventValue } from '../../../shared/event-value';

/** Test-message card of the mail connector: sends with the stored configuration. */
@Component({
  selector: 'app-mail-test',
  imports: [TranslatePipe],
  templateUrl: './mail-test.html',
  styleUrl: './mail-test.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MailTest {
  readonly recipient = model.required<string>();
  readonly canTest = input.required<boolean>();
  readonly testing = input.required<boolean>();
  readonly result = input.required<{ sent: boolean; detail: Message } | null>();
  readonly send = output<void>();

  protected readonly eventValue = eventValue;
}
