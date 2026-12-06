import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { QueueSummary } from '../../../core/mailserver.models';
import { formatAge } from '../../../shared/format';
import { Tile } from '../tile';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

/** Dashboard tile: mail queue: the deferred backlog is what warrants attention. */
@Component({
  selector: 'app-queue-card',
  imports: [RouterLink, TranslatePipe],
  templateUrl: './queue-card.html',
  styleUrl: './queue-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QueueCard {
  readonly tile = input.required<Tile<QueueSummary>>();

  protected readonly formatAge = formatAge;

  /** Messages Postfix has postponed: the count that actually warrants attention. */
  protected readonly deferredCount = computed(() => this.tile().data?.counts['deferred'] ?? 0);

  /** Arrival time of the oldest queued message, the age of the backlog. */
  protected readonly oldestQueued = computed(() => {
    const messages = this.tile().data?.messages ?? [];
    const arrivals = messages.map(m => m.arrival_time).filter((a): a is string => a !== null);
    return arrivals.length ? arrivals.reduce((a, b) => (a < b ? a : b)) : null;
  });

  protected readonly queueCountEntries = computed(() =>
    Object.entries(this.tile().data?.counts ?? {})
  );
}
