import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { MailboxUsageSummary } from '../../../core/mailbox.models';
import { formatBytes } from '../../../shared/format';
import { Tile } from '../tile';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

/** How many mailboxes the storage breakdown lists. */
const TOP_MAILBOXES = 5;

/** Dashboard tile: which mailboxes actually fill the disk. */
@Component({
  selector: 'app-largest-mailboxes-card',
  imports: [TranslatePipe],
  templateUrl: './largest-mailboxes-card.html',
  styleUrl: './largest-mailboxes-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LargestMailboxesCard {
  readonly tile = input.required<Tile<MailboxUsageSummary>>();

  protected readonly formatBytes = formatBytes;

  /** The heaviest mailboxes, already ordered by the API. */
  protected readonly topMailboxes = computed(
    () => this.tile().data?.mailboxes.slice(0, TOP_MAILBOXES) ?? []
  );
}
