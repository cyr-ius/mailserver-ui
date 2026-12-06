import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormField } from '@angular/forms/signals';

import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { eventValue } from '../../shared/event-value';
import { FieldError } from '../../shared/field-error/field-error';
import { SortHeader } from '../../shared/sort-header/sort-header';
import { TableSearch } from '../../shared/table-search/table-search';
import { Fail2banStore } from './fail2ban.store';

/** "Bans & jails" tab: ban an IP, banned IPs and the jail counters. */
@Component({
  selector: 'app-fail2ban-overview',
  imports: [FieldError, FormField, SortHeader, TableSearch, TranslatePipe],
  templateUrl: './fail2ban-overview.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Fail2banOverview {
  protected readonly store = inject(Fail2banStore);
  protected readonly eventValue = eventValue;
}
