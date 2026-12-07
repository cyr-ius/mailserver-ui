import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { TlsCertificate } from '../../../core/mailserver.models';
import { Tile } from '../tile';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

/** Days before expiry at which the TLS certificate turns from warning to danger. */
const TLS_CRITICAL_DAYS = 15;
const TLS_WARNING_DAYS = 30;

/** Dashboard tile: tLS certificate: expiry is the failure operators notice too late. */
@Component({
  selector: 'app-tls-card',
  imports: [RouterLink, TranslatePipe],
  templateUrl: './tls-card.html',
  styleUrl: './tls-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TlsCard {
  readonly tile = input.required<Tile<TlsCertificate>>();

  /** Bootstrap contextual class reflecting how close the certificate is to expiry. */
  protected readonly tlsClass = computed(() => {
    const days = this.tile().data?.days_remaining;
    if (days === null || days === undefined) {
      return 'text-body-secondary';
    }
    if (days < TLS_CRITICAL_DAYS) {
      return 'text-danger';
    }
    return days < TLS_WARNING_DAYS ? 'text-warning' : 'text-success';
  });
}
