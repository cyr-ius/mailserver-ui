import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Mailbox } from '../../../core/mailbox.models';
import { DkimKey } from '../../../core/mailserver.models';
import { Tile } from '../tile';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

/** Dashboard tile: dKIM coverage: an unsigned domain quietly loses deliverability. */
@Component({
  selector: 'app-dkim-card',
  imports: [RouterLink, TranslatePipe],
  templateUrl: './dkim-card.html',
  styleUrl: './dkim-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DkimCard {
  readonly dkim = input.required<Tile<DkimKey[]>>();
  readonly mailboxes = input.required<Tile<Mailbox[]>>();

  /** Every domain the mailboxes span; the mailserver hosts exactly these. */
  private readonly domains = computed(() => {
    const mailboxes = this.mailboxes().data;
    return mailboxes ? [...new Set(mailboxes.map(m => m.domain))].sort() : [];
  });

  /**
   * Which hosted domains sign their outgoing mail. Needs both tiles, so it stays
   * null until each has loaded; a domain without a DKIM key, or whose key Rspamd
   * is not told to sign with, silently loses deliverability: this surfaces it.
   */
  protected readonly dkimCoverage = computed(() => {
    const keys = this.dkim().data;
    const domains = this.domains();
    if (!keys || domains.length === 0) {
      return null;
    }
    const signed = new Set(keys.filter(key => key.signing_configured).map(key => key.domain));
    const missing = domains.filter(domain => !signed.has(domain));
    return { signed: domains.length - missing.length, total: domains.length, missing };
  });
}
