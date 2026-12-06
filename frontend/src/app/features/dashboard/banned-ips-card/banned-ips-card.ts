import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Fail2banStatus } from '../../../core/fail2ban.models';
import { Tile } from '../tile';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

/** Dashboard tile: banned IPs, broken down by the jail that caught them. */
@Component({
  selector: 'app-banned-ips-card',
  imports: [RouterLink, TranslatePipe],
  templateUrl: './banned-ips-card.html',
  styleUrl: './banned-ips-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BannedIpsCard {
  readonly tile = input.required<Tile<Fail2banStatus>>();

  protected readonly bannedIpsCount = computed(() =>
    (this.tile().data?.jails ?? []).reduce((total, jail) => total + jail.currently_banned, 0)
  );

  /** Jails that currently hold at least one IP, most populated first. */
  protected readonly activeJails = computed(() =>
    (this.tile().data?.jails ?? [])
      .filter(jail => jail.currently_banned > 0)
      .sort((a, b) => b.currently_banned - a.currently_banned)
  );
}
