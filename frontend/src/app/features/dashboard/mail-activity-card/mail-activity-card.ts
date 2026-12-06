import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { MailStats } from '../../../core/mailserver.models';
import { Tile } from '../tile';

/** Dashboard tile: what the mail log says happened over the trailing window. */
@Component({
  selector: 'app-mail-activity-card',
  templateUrl: './mail-activity-card.html',
  styleUrl: './mail-activity-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MailActivityCard {
  readonly tile = input.required<Tile<MailStats>>();
}
