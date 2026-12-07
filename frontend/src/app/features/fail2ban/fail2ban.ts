import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { Fail2banLog } from './fail2ban-log';
import { Fail2banOverview } from './fail2ban-overview';
import { Fail2banPolicy } from './fail2ban-policy';
import { Fail2banStore } from './fail2ban.store';

@Component({
  selector: 'app-fail2ban',
  imports: [Fail2banLog, Fail2banOverview, Fail2banPolicy, TranslatePipe],
  providers: [Fail2banStore],
  templateUrl: './fail2ban.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Fail2ban {
  protected readonly store = inject(Fail2banStore);

  constructor() {
    void this.store.loadStatus();
  }
}
