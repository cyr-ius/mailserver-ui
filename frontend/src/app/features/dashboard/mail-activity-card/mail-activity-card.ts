import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { MailStats } from '../../../core/mailserver.models';
import { Tile } from '../tile';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

/** Dashboard tile: what the mail log says happened over the trailing window. */
@Component({
  selector: 'app-mail-activity-card',
  imports: [TranslatePipe],
  templateUrl: './mail-activity-card.html',
  styleUrl: './mail-activity-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MailActivityCard {
  readonly tile = input.required<Tile<MailStats>>();
}
