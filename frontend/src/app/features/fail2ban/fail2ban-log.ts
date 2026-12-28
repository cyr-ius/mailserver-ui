import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { LocalDatePipe, TranslatePipe } from '../../core/i18n/translate.pipe';
import { eventValue } from '../../shared/event-value';
import { SearchInput } from '../../shared/search-input/search-input';
import { Fail2banStore } from './fail2ban.store';

/** "Log" tab: the trailing lines of the fail2ban log, parsed, searchable and sortable. */
@Component({
  selector: 'app-fail2ban-log',
  imports: [LocalDatePipe, SearchInput, TranslatePipe],
  templateUrl: './fail2ban-log.html',
  styleUrl: './fail2ban-log.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Fail2banLog {
  protected readonly store = inject(Fail2banStore);
  protected readonly eventValue = eventValue;

  /** Colour a level badge by severity; anything unknown stays neutral. */
  protected levelBadgeClass(level: string): string {
    switch (level) {
      case 'CRITICAL':
      case 'ERROR':
        return 'text-bg-danger';
      case 'WARNING':
        return 'text-bg-warning';
      case 'NOTICE':
        return 'text-bg-info';
      default:
        return 'text-bg-light';
    }
  }
}
