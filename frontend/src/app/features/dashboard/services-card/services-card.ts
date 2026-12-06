import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { ServiceStatus } from '../../../core/mailserver.models';
import { Tile } from '../tile';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

/** Dashboard tile: the processes supervisor runs inside the mailserver container. */
@Component({
  selector: 'app-services-card',
  imports: [TranslatePipe],
  templateUrl: './services-card.html',
  styleUrl: './services-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServicesCard {
  readonly tile = input.required<Tile<ServiceStatus[]>>();

  /** Processes supervisor gave up on. Excludes the many a disabled feature leaves STOPPED. */
  protected readonly servicesFailed = computed(() =>
    (this.tile().data ?? []).filter(service => service.failed)
  );

  protected readonly servicesRunning = computed(() =>
    (this.tile().data ?? []).filter(service => service.running)
  );

  /** Running first, then failed, then the merely disabled ones. */
  protected readonly sortedServices = computed(() =>
    [...(this.tile().data ?? [])].sort((a, b) => {
      const rank = (service: ServiceStatus) => (service.running ? 0 : service.failed ? 1 : 2);
      return rank(a) - rank(b) || a.name.localeCompare(b.name);
    })
  );
}
